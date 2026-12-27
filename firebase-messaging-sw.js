importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyBbcwU3rqd-1aNa488q5C1FU0vRlse4MNk",
  authDomain: "ude-notifications.firebaseapp.com",
  projectId: "ude-notifications",
  storageBucket: "ude-notifications.firebasestorage.app",
  messagingSenderId: "1046929009298",
  appId: "1:1046929009298:web:10a9f023fae07e7615544",
  measurementId: "G-TB5863H07T"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = payload.notification?.title || "UDE — إشعار جديد";
  const options = {
    body: payload.notification?.body || "لديك إعلان جديد من مجلس التلاميذ.",
    icon: "/sd/assets/hero.webp",
    data: { url: payload.fcmOptions?.link || "https://ude2027.github.io/sd/" }
  };
  self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = event.notification.data?.url || "https://ude2027.github.io/sd/";
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    for (const client of windows) {
      if ("focus" in client) {
        client.navigate(target);
        return client.focus();
      }
    }
    return clients.openWindow(target);
  }));
});
