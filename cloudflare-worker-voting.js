let cachedAccessToken = null;
let tokenExpiresAt = 0;

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://ude2027.github.io",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Content-Type": "application/json; charset=utf-8"
};

function response(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}

function base64url(data) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function getAccessToken(account) {
  if (cachedAccessToken && Date.now() < tokenExpiresAt) return cachedAccessToken;

  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64url(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  }));

  const unsigned = header + "." + claim;
  const pem = account.private_key
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s/g, "");
  const keyBytes = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8",
    keyBytes,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned)
  );
  const assertion = unsigned + "." + base64url(new Uint8Array(signature));

  const result = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });
  const data = await result.json();
  if (!result.ok) throw new Error(data.error_description || data.error || "Firebase authentication failed");

  cachedAccessToken = data.access_token;
  tokenExpiresAt = Date.now() + (data.expires_in - 60) * 1000;
  return cachedAccessToken;
}

function isAdmin(request, env) {
  const configuredSecret = env.ADMIN_SECRET;
  const authorization = request.headers.get("Authorization");
  return Boolean(configuredSecret && authorization === "Bearer " + configuredSecret);
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new Error("Invalid JSON body");
  }
}

async function listPolls(env, voterId = null) {
  const pollResult = await env.DB.prepare(
    "SELECT id, question, options_json, is_active, created_at FROM polls WHERE is_hidden = 0 ORDER BY id DESC"
  ).all();
  const voteResult = await env.DB.prepare(
    "SELECT poll_id, option_index, COUNT(*) AS total FROM poll_votes GROUP BY poll_id, option_index"
  ).all();

  const totalsByPoll = new Map();
  for (const row of voteResult.results || []) {
    if (!totalsByPoll.has(row.poll_id)) totalsByPoll.set(row.poll_id, {});
    totalsByPoll.get(row.poll_id)[row.option_index] = Number(row.total) || 0;
  }

  let myVotes = new Map();
  if (typeof voterId === "string" && voterId.length >= 8 && voterId.length <= 100) {
    const mine = await env.DB.prepare(
      "SELECT poll_id, option_index FROM poll_votes WHERE voter_id = ?"
    ).bind(voterId).all();
    myVotes = new Map((mine.results || []).map(row => [row.poll_id, Number(row.option_index)]));
  }

  return (pollResult.results || []).map(row => {
    let options = [];
    try { options = JSON.parse(row.options_json); } catch { options = []; }
    const countsObject = totalsByPoll.get(row.id) || {};
    const counts = options.map((_, index) => Number(countsObject[index] || 0));
    return {
      id: row.id,
      question: row.question,
      options,
      isActive: Number(row.is_active) === 1,
      createdAt: row.created_at,
      counts,
      totalVotes: counts.reduce((sum, count) => sum + count, 0),
      myVote: myVotes.has(row.id) ? myVotes.get(row.id) : null
    };
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);

    try {
      if (request.method === "GET" && url.pathname === "/") {
        return response({ status: "ok", service: "UDE notifications and polls" });
      }

      if (request.method === "POST" && url.pathname === "/subscribe") {
        const body = await readJson(request);
        const token = body.token;
        if (typeof token !== "string" || token.length < 20 || token.length > 4096) {
          return response({ error: "Invalid token" }, 400);
        }

        await env.DB.prepare(
          "INSERT INTO subscriptions (token) VALUES (?) ON CONFLICT(token) DO UPDATE SET updated_at = CURRENT_TIMESTAMP"
        ).bind(token).run();
        return response({ success: true });
      }

      if (request.method === "POST" && url.pathname === "/send") {
        if (!isAdmin(request, env)) return response({ error: "Unauthorized" }, 401);

        const body = await readJson(request);
        const title = String(body.title || "").trim();
        const message = String(body.message || "").trim();
        if (!title || !message || title.length > 100 || message.length > 1000) {
          return response({ error: "Invalid title or message" }, 400);
        }

        const account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
        const accessToken = await getAccessToken(account);
        const rows = await env.DB.prepare("SELECT token FROM subscriptions").all();
        const tokens = rows.results || [];
        let sent = 0;
        let failed = 0;

        for (const row of tokens) {
          const result = await fetch(
            "https://fcm.googleapis.com/v1/projects/" + account.project_id + "/messages:send",
            {
              method: "POST",
              headers: {
                Authorization: "Bearer " + accessToken,
                "Content-Type": "application/json"
              },
              body: JSON.stringify({
                message: {
                  token: row.token,
                  notification: { title, body: message },
                  webpush: { fcm_options: { link: "https://ude2027.github.io/sd/" } }
                }
              })
            }
          );

          if (result.ok) {
            sent++;
          } else {
            failed++;
            const errorText = await result.text();
            if (errorText.includes("UNREGISTERED") || errorText.includes("registration-token-not-registered")) {
              await env.DB.prepare("DELETE FROM subscriptions WHERE token = ?").bind(row.token).run();
            }
          }
        }

        await env.DB.prepare(
          "INSERT INTO notification_logs (title, message) VALUES (?, ?)"
        ).bind(title, message).run();
        return response({ success: true, total: tokens.length, sent, failed });
      }

      if (request.method === "POST" && url.pathname === "/visit") {
        const body = await readJson(request);
        const visitorId = body.visitorId;
        if (typeof visitorId !== "string" || visitorId.length < 20 || visitorId.length > 80) {
          return response({ error: "Invalid visitor ID" }, 400);
        }
        await env.DB.prepare(
          "INSERT INTO site_visitors (visitor_id, visits, first_seen, last_seen) VALUES (?, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP) ON CONFLICT(visitor_id) DO UPDATE SET visits = visits + 1, last_seen = CURRENT_TIMESTAMP"
        ).bind(visitorId).run();
        return response({ success: true });
      }

      if (request.method === "GET" && url.pathname === "/admin/visitor-stats") {
        if (!isAdmin(request, env)) return response({ error: "Unauthorized" }, 401);
        const total = await env.DB.prepare(
          "SELECT COUNT(*) AS total FROM site_visitors"
        ).first();
        const today = await env.DB.prepare(
          "SELECT COUNT(*) AS total FROM site_visitors WHERE date(last_seen) = date('now')"
        ).first();
        const visits = await env.DB.prepare(
          "SELECT COALESCE(SUM(visits), 0) AS total FROM site_visitors"
        ).first();
        return response({
          success: true,
          uniqueVisitors: Number(total?.total || 0),
          visitorsToday: Number(today?.total || 0),
          totalVisits: Number(visits?.total || 0)
        });
      }

      if (request.method === "GET" && url.pathname === "/polls") {
        const voterId = url.searchParams.get("voterId");
        const polls = await listPolls(env, voterId);
        return response({ success: true, polls });
      }

      if (request.method === "POST" && url.pathname === "/poll/create") {
        if (!isAdmin(request, env)) return response({ error: "Unauthorized" }, 401);

        const body = await readJson(request);
        const question = String(body.question || "").trim();
        const rawOptions = Array.isArray(body.options) ? body.options : [];
        const options = rawOptions.map(option => String(option).trim()).filter(Boolean);

        if (!question || question.length > 200) {
          return response({ error: "السؤال مطلوب وبحد أقصى 200 حرف." }, 400);
        }
        if (options.length < 2 || options.length > 6 || options.some(option => option.length > 100)) {
          return response({ error: "خاص يكونو بين جوج و6 اختيارات، وكل اختيار أقل من 100 حرف." }, 400);
        }
        if (new Set(options.map(option => option.toLowerCase())).size !== options.length) {
          return response({ error: "كاين اختيار مكرر." }, 400);
        }

        const result = await env.DB.prepare(
          "INSERT INTO polls (question, options_json, is_active) VALUES (?, ?, 1)"
        ).bind(question, JSON.stringify(options)).run();
        return response({ success: true, pollId: result.meta?.last_row_id ?? null });
      }

      if (request.method === "POST" && url.pathname === "/vote") {
        const body = await readJson(request);
        const pollId = Number(body.pollId);
        const optionIndex = Number(body.optionIndex);
        const voterId = body.voterId;

        if (!Number.isInteger(pollId) || pollId < 1 || !Number.isInteger(optionIndex) || optionIndex < 0) {
          return response({ error: "اختيار غير صالح." }, 400);
        }
        if (typeof voterId !== "string" || voterId.length < 8 || voterId.length > 100) {
          return response({ error: "معرّف التصويت غير صالح." }, 400);
        }

        const poll = await env.DB.prepare(
          "SELECT options_json, is_active FROM polls WHERE id = ?"
        ).bind(pollId).first();
        if (!poll) return response({ error: "التصويت غير موجود." }, 404);
        if (Number(poll.is_active) !== 1) return response({ error: "هذا التصويت مغلق." }, 409);

        let options;
        try { options = JSON.parse(poll.options_json); } catch { options = []; }
        if (!Array.isArray(options) || optionIndex >= options.length) {
          return response({ error: "الاختيار غير موجود." }, 400);
        }

        try {
          await env.DB.prepare(
            "INSERT INTO poll_votes (poll_id, voter_id, option_index) VALUES (?, ?, ?)"
          ).bind(pollId, voterId, optionIndex).run();
        } catch (error) {
          const message = String(error.message || error);
          if (message.toLowerCase().includes("unique") || message.toLowerCase().includes("constraint")) {
            return response({ error: "سبق ليك صوتي فهاد التصويت." }, 409);
          }
          throw error;
        }

        return response({ success: true });
      }

      if (request.method === "POST" && url.pathname === "/poll/hide") {
        if (!isAdmin(request, env)) return response({ error: "Unauthorized" }, 401);
        const body = await readJson(request);
        const pollId = Number(body.pollId);
        if (!Number.isInteger(pollId) || pollId < 1) {
          return response({ error: "رقم التصويت غير صالح." }, 400);
        }
        const result = await env.DB.prepare(
          "UPDATE polls SET is_hidden = 1 WHERE id = ? AND is_hidden = 0"
        ).bind(pollId).run();
        if (result.meta?.changes === 0) {
          return response({ error: "التصويت غير موجود أو مخفي من قبل." }, 404);
        }
        return response({ success: true, message: "تم إخفاء التصويت مع الاحتفاظ بالأصوات." });
      }

      if (request.method === "POST" && url.pathname === "/poll/close") {
        if (!isAdmin(request, env)) return response({ error: "Unauthorized" }, 401);
        const body = await readJson(request);
        const pollId = Number(body.pollId);
        if (!Number.isInteger(pollId) || pollId < 1) {
          return response({ error: "رقم التصويت غير صالح." }, 400);
        }

        const result = await env.DB.prepare(
          "UPDATE polls SET is_active = 0 WHERE id = ? AND is_active = 1"
        ).bind(pollId).run();
        if (result.meta?.changes === 0) {
          return response({ error: "التصويت غير موجود أو مغلق من قبل." }, 404);
        }
        return response({ success: true });
      }

      return response({ error: "Not found" }, 404);
    } catch (error) {
      return response({ error: error.message || "Server error" }, 500);
    }
  }
};