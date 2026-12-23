// Рахує рухи за датчиком телефона. На сервер іде лише кількість рухів.
//   createCounter({ min, gap }) → push(x, y, z, мс) повертає true, коли зараховано новий рух.
//   Прибираємо силу тяжіння (повільне середнє) і чекаємо, поки поштовх перевищить min, а потім згасне.
//   min у м/с²; gap — найкоротший час між двома рухами, щоб один помах не зарахувався двічі.
(function (root) {
  function createCounter(o) {
    var min = o.min, gap = o.gap, g = null, high = false, lastAt = -1e9, prev = 0;
    return function push(x, y, z, now) {
      if (![x, y, z].every(Number.isFinite)) return false;
      if (!g || now - prev > 1000) { g = [x, y, z]; prev = now; high = false; return false; }
      var k = Math.min(1, (now - prev) / 500); prev = now;
      g = [g[0] + (x - g[0]) * k, g[1] + (y - g[1]) * k, g[2] + (z - g[2]) * k];
      var a = Math.hypot(x - g[0], y - g[1], z - g[2]);
      if (high && a < min * 0.6) high = false;
      if (!high && a > min && now - lastAt >= gap) { high = true; lastAt = now; return true; }
      return false;
    };
  }
  // Просить дозвіл (iPhone питає лише після дотику) і перевіряє, що датчик справді надсилає дані.
  function request() {
    var D = root.DeviceMotionEvent;
    if (!D) return Promise.resolve(false);
    var ask = typeof D.requestPermission === 'function' ? D.requestPermission() : Promise.resolve('granted');
    return ask.then(function (v) {
      if (v !== 'granted') return false;
      return new Promise(function (done) {
        var end = function (ok) { clearTimeout(t); root.removeEventListener('devicemotion', on); done(ok); };
        var on = function (e) { var a = e.accelerationIncludingGravity; if (a && a.x != null) end(true); };
        var t = setTimeout(function () { end(false); }, 1500);
        root.addEventListener('devicemotion', on);
      });
    }).catch(function () { return false; });
  }
  var api = { createCounter: createCounter, request: request, 
    // Вікно з питанням показують лише iPhone та iPad. В інших браузерах ця функція теж буває, але дозвіл дають одразу.
    asks: function () { return Boolean(root.DeviceMotionEvent && typeof root.DeviceMotionEvent.requestPermission === 'function' && /iPhone|iPad|iPod|Macintosh/.test(root.navigator.userAgent)); }  };
  root.BattleMotion = api;
})(window);
