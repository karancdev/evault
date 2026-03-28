self.addEventListener('push', function(event) {
  if (event.data) {
    const data = event.data.json();
    
    event.waitUntil(
      self.registration.showNotification(data.title, {
        body: data.body,
        icon: data.icon,
        // Pass the URL into the 'data' object so the click event can read it
        data: { url: data.url } 
      })
    );
  }
});

self.addEventListener('notificationclick', function(event) {
  event.notification.close(); // Close the notification popup
  
  // Get the deep link URL we passed from the Edge Function
  const urlToOpen = event.notification.data.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(windowClients) {
      // 1. Check if the user already has PackPulse open in a tab
      for (let i = 0; i < windowClients.length; i++) {
        let client = windowClients[i];
        // If it's open, focus that tab and navigate to the specific pack URL
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate(urlToOpen);
          return client.focus();
        }
      }
      // 2. If they have the app completely closed, open a new window to the pack URL
      if (clients.openWindow) {
        return clients.openWindow(urlToOpen);
      }
    })
  );
});
