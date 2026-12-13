/* Vilaça Joias · aviso de live (R-296). Só recebe a notificação e abre a tela do cliente. Não guarda dados em cache. */
self.addEventListener('install', function(){ self.skipWaiting(); });
self.addEventListener('activate', function(e){ e.waitUntil(self.clients.claim()); });
self.addEventListener('push', function(e){
  var d = {}; try{ d = e.data ? e.data.json() : {}; }catch(x){}
  e.waitUntil(self.registration.showNotification(d.titulo || 'Vilaça Joias', { body:d.texto || '', icon:'/icon-192.png?v=6', badge:'/icon-192.png?v=6', data:{ url:d.url || '/#/live' } }));
});
self.addEventListener('notificationclick', function(e){
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || '/#/live';
  e.waitUntil(self.clients.matchAll({ type:'window', includeUncontrolled:true }).then(function(l){ for(var i = 0; i < l.length; i++){ if('focus' in l[i]){ l[i].navigate(url); return l[i].focus(); } } return self.clients.openWindow(url); }));
});
