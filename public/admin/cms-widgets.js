/* Кабинет редактора «Гидрологии»: свои виджеты и предпросмотр.
 * 1) «photos» — фотографии альбома пачкой: выбрать или перетащить сразу много файлов.
 *    Каждое фото уменьшается до 2000 px (и миниатюра 640 px), чтобы сайт грузился быстро.
 *    На новые фото ставится водяной знак (логотип), если не снять галочку; по умолчанию — как в настройках сайта.
 * 1а) «photo» — одно фото (обложка и фото проекта): то же уменьшение и водяной знак, значение — путь к файлу.
 * 2) Предпросмотр статей, событий и галереи в стилях сайта (preview.css).
 */
(function () {
  var MAX = 2000, THUMB = 640, Q = 0.85;
  // только что загруженные фото: показываем их сразу, ещё до выкладки на сайт
  var BLOBS = window.__gidroBlobs = window.__gidroBlobs || {};
  function look(path) { return BLOBS[path] || path; }
  var TR = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya' };
  function slug(s) {
    return String(s || '').toLowerCase().split('').map(function (c) { return TR[c] !== undefined ? TR[c] : c; }).join('')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  }
  function toArr(v) {
    if (!v) return [];
    if (v.toJS) v = v.toJS();
    return Array.isArray(v) ? v.map(function (p) { return typeof p === 'string' ? { src: p, thumb: '' } : { src: p.src || '', thumb: p.thumb || '' }; }) : [];
  }
  function loadBitmap(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return createImageBitmap(file); });
    }
    return new Promise(function (res, rej) {
      var img = new Image(), u = URL.createObjectURL(file);
      img.onload = function () { URL.revokeObjectURL(u); res(img); };
      img.onerror = function (e) { URL.revokeObjectURL(u); rej(e); };
      img.src = u;
    });
  }
  /* ---------- Водяной знак ----------
   * Логотип впекается в фото прямо в браузере, при загрузке из кабинета. Уже загруженные фото не меняются.
   * Берём светлый логотип (/logo-light.svg: буквы #F3F1EC, капля #0083C3), а не обычный (/logo.svg: буквы
   * почти чёрные #1B1918): на фото водоёмов много тёмной воды и зелени, где тёмные буквы пропадают.
   * Чтобы светлые буквы читались и на светлом (небо, плитка, снег), под знак кладём мягкую тёмную тень.
   * Файл с того же сайта, поэтому холст не становится «заражённым» (tainted) и фото сохраняется. */
  var LOGO_URL = '/logo-light.svg', LOGO_RATIO = 41 / 160; // viewBox логотипа 160×41
  var logoP = null;
  // Загружаем логотип один раз и запоминаем. При ошибке вернётся null (а следующая загрузка попробует снова).
  function loadLogo() {
    if (logoP) return logoP;
    logoP = new Promise(function (res, rej) {
      var img = new Image();
      img.onload = function () { res(img); };
      img.onerror = rej;
      img.src = LOGO_URL;
    }).then(function (img) {
      // Проверка: холст с логотипом должен оставаться читаемым, иначе фото не сохранится
      var t = document.createElement('canvas'); t.width = 16; t.height = 4;
      var c = t.getContext('2d'); c.drawImage(img, 0, 0, 16, 4); c.getImageData(0, 0, 1, 1);
      return img;
    }).catch(function () { logoP = null; return null; });
    return logoP;
  }
  // Рисует знак в правом нижнем углу холста ctx размером w×hgt.
  function drawWatermark(ctx, w, hgt, logo) {
    if (!logo) return;
    var lw = Math.min(w, Math.max(120, w * 0.18)), lh = lw * LOGO_RATIO, pad = w * 0.03;
    var x = Math.max(0, w - pad - lw), y = Math.max(0, hgt - pad - lh);
    ctx.save();
    ctx.globalAlpha = 0.6;
    // тень плотная и узкая: размытая и бледная на светлом фоне почти не видна (проверено на пробных картинках)
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = Math.max(3, lw * 0.025);
    ctx.shadowOffsetX = 0; ctx.shadowOffsetY = Math.max(1, lw * 0.006);
    ctx.drawImage(logo, x, y, lw, lh);
    ctx.restore();
  }
  // Уменьшает картинку до max px по длинной стороне и, если передан logo, ставит знак. Возвращает холст.
  function renderPhoto(bmp, max, logo) {
    var w = bmp.width, hgt = bmp.height, k = Math.min(1, max / Math.max(w, hgt));
    var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(hgt * k);
    var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    drawWatermark(ctx, c.width, c.height, logo);
    return c;
  }
  /* Каждый файл — со своим «отпечатком» (комментарий JPEG с именем файла сразу после начала файла).
   * Зачем: Decap хранит загруженные, но ещё не сохранённые фото записи в списке, где номер файла —
   * хэш его содержимого (decap-cms-core, actions/mediaLibrary.ts persistMedia: id = getBlobSHA(file);
   * reducers/entryDraft.js ADD_DRAFT_ENTRY_MEDIA_FILE: mediaFiles.filterNot(file.id === payload.id)).
   * Два файла с одинаковым содержимым под разными именами там затирают друг друга, и при сохранении
   * в репозиторий уходит только последний. Так 17.12 потерялась обложка проекта: то же фото загрузили
   * и обложкой, и в «Фото проекта» — сжатые копии вышли байт в байт одинаковыми. То же грозило
   * маленьким фото в галерее (фото и миниатюра одинаковые) и одному фото в двух альбомах.
   * Имя файла у нас всегда уникальное, значит и содержимое теперь уникально. Картинку это не меняет. */
  function tagJpeg(blob, name) {
    return blob.arrayBuffer().then(function (buf) {
      var src = new Uint8Array(buf);
      if (src[0] !== 0xFF || src[1] !== 0xD8) return new File([blob], name, { type: 'image/jpeg' });
      var text = 'gidrologia.ru ' + String(name).replace(/[^\x20-\x7e]/g, '_').slice(0, 200);
      var seg = new Uint8Array(4 + text.length), len = text.length + 2;
      seg[0] = 0xFF; seg[1] = 0xFE; seg[2] = len >> 8; seg[3] = len & 255;
      for (var i = 0; i < text.length; i++) seg[4 + i] = text.charCodeAt(i);
      // после SOI и, если есть, после блока JFIF (APP0) — многие программы ждут его первым
      var at = 2;
      if (src[2] === 0xFF && src[3] === 0xE0) at = 4 + ((src[4] << 8) | src[5]);
      if (at > src.length) at = 2;
      return new File([src.subarray(0, at), seg, src.subarray(at)], name, { type: 'image/jpeg' });
    });
  }
  function shrink(bmp, max, name, logo) {
    var c = renderPhoto(bmp, max, logo);
    return new Promise(function (res, rej) {
      c.toBlob(function (b) { b ? res(b) : rej(new Error('toBlob')); }, 'image/jpeg', Q);
    }).then(function (b) { return tagJpeg(b, name); });
  }
  // Для проверки из консоли браузера
  window.__gidroWatermark = { loadLogo: loadLogo, draw: drawWatermark, render: renderPhoto };

  /* Настройка «Водяной знак на новых фото» живёт в src/data/site.json (Тексты сайта → Контакты и главная).
   * Виджет читает опубликованный файл из ветки main через посредника кабинета /admin/api/ (тот же путь,
   * которым кабинет сам читает репозиторий; вход сотрудника уже проверен). Так выключатель работает
   * без правок кода и без пересборки сайта. Заголовок Accept: raw просит у GitHub сам файл; на всякий
   * случай понимаем и ответ в base64. Результат запоминаем до перезагрузки кабинета.
   * При любой ошибке считаем, что знак включён. */
  var WM_URL = '/admin/api/repos/Gidrologia112/gidrologia-site/contents/src/data/site.json?ref=main';
  var wmP = null;
  function watermarkDefault() {
    if (wmP) return wmP;
    wmP = fetch(WM_URL, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/vnd.github.raw' } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(function (t) {
        var j = JSON.parse(t);
        if (j && typeof j.content === 'string' && j.encoding === 'base64') {
          var bin = atob(j.content.replace(/\s+/g, '')), bytes = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          j = JSON.parse(new TextDecoder('utf-8').decode(bytes));
        }
        return !(j && j.watermark === false);
      })
      .catch(function () { return true; });
    return wmP;
  }
  // Логотип для этой загрузки: null, если знак выключен или логотип не загрузился (тогда warn = true)
  function logoFor(use) {
    if (!use) return Promise.resolve({ logo: null, warn: false });
    return loadLogo().then(function (logo) { return { logo: logo, warn: !logo }; });
  }
  var WM_WARN = 'Не получилось загрузить логотип, поэтому водяной знак не поставлен. Проверьте интернет и обновите страницу, если знак нужен.';
  // Картинка уже нарисована на холстах — освобождаем память (важно на телефонах при пачке больших фото)
  function freeBitmap(bmp) { try { if (bmp && bmp.close) bmp.close(); } catch (e) {} }
  // Общая часть виджетов: галочка «Поставить водяной знак», по умолчанию — как в настройках сайта
  var wmMixin = {
    componentDidMount: function () {
      var self = this; this._alive = true;
      watermarkDefault().then(function (v) { if (self._alive && self.state.wm === null) self.setState({ wm: v }); });
    },
    componentWillUnmount: function () { this._alive = false; },
    useWm: function () { return this.state.wm !== false; },
    // Ставить ли знак на эту загрузку. Если настройка сайта ещё не прочитана (фото бросили сразу
    // после открытия записи), сначала дожидаемся её, иначе при выключенной настройке знак встанет.
    wmReady: function () {
      return this.state.wm === null ? watermarkDefault() : Promise.resolve(this.state.wm !== false);
    },
    wmToggle: function () {
      var self = this;
      return h('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: '#313d3e', margin: '10px 0 0', cursor: 'pointer' } },
        h('input', { type: 'checkbox', checked: this.useWm(), disabled: this.state.busy, onChange: function (e) { self.setState({ wm: e.target.checked }); }, style: { width: '18px', height: '18px' } }),
        h('span', null, 'Поставить водяной знак — логотип «Гидрологии» в углу новых фото')
      );
    },
  };
  function publicFolder(props) {
    var f = props.field && props.field.get && props.field.get('public_folder');
    if (!f && props.config && props.config.get) f = props.config.get('public_folder');
    return String(f || '/img/uploads').replace(/\/+$/, '');
  }

  var PhotosControl = createClass(Object.assign({
    getInitialState: function () { return { busy: false, done: 0, total: 0, err: '', warn: '', over: false, wm: null }; },
    list: function () { return toArr(this.props.value); },
    set: function (arr) { this.props.onChange(arr); },
    add: function (files) {
      var self = this, props = this.props;
      files = Array.prototype.filter.call(files || [], function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name); });
      if (!files.length || this.state.busy) return;
      var stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      var title = '';
      try { title = props.entry && props.entry.getIn(['data', 'title']); } catch (e) {}
      var base = 'gal-' + stamp + '-' + (slug(title) || 'foto') + '-' + Math.random().toString(36).slice(2, 6);
      var folder = publicFolder(props);
      var added = [];
      this.setState({ busy: true, done: 0, total: files.length, err: '', warn: '' });
      var i = 0, logo = null;
      function next() {
        if (i >= files.length) {
          self.set(self.list().concat(added));
          self.setState({ busy: false });
          return;
        }
        var f = files[i], n = String(i + 1).padStart(2, '0'); i++;
        loadBitmap(f).then(function (bmp) {
          var p = Promise.all([shrink(bmp, MAX, base + '-' + n + '.jpg', logo), shrink(bmp, THUMB, base + '-' + n + '-m.jpg', logo)]);
          freeBitmap(bmp);
          return p;
        }).then(function (pair) {
          return props.onPersistMedia(pair[0], { field: props.field }).then(function () {
            return props.onPersistMedia(pair[1], { field: props.field });
          }).then(function () {
            var a = folder + '/' + pair[0].name, t = folder + '/' + pair[1].name;
            BLOBS[a] = URL.createObjectURL(pair[0]); BLOBS[t] = URL.createObjectURL(pair[1]);
            added.push({ src: a, thumb: t });
          });
        }).catch(function () {
          self.setState({ err: 'Не удалось обработать «' + f.name + '». Если это HEIC с iPhone — сохраните фото как JPEG.' });
        }).then(function () {
          self.setState({ done: i });
          next();
        });
      }
      this.wmReady().then(logoFor).then(function (r) {
        logo = r.logo;
        if (r.warn) self.setState({ warn: WM_WARN });
        next();
      });
    },
    move: function (idx, d) {
      var a = this.list(), j = idx + d; if (j < 0 || j >= a.length) return;
      var t = a[idx]; a[idx] = a[j]; a[j] = t; this.set(a);
    },
    remove: function (idx) { var a = this.list(); a.splice(idx, 1); this.set(a); },
    render: function () {
      var self = this, list = this.list(), st = this.state, props = this.props;
      var src = function (p) { return look(p.thumb || p.src); };
      var btn = { border: '1px solid #c9ccd4', background: '#fff', borderRadius: '6px', cursor: 'pointer', fontSize: '13px', padding: '2px 8px', minHeight: '28px' };
      return h('div', { className: props.classNameWrapper, style: { padding: '14px' } },
        h('label', {
          onDragOver: function (e) { e.preventDefault(); if (!st.over) self.setState({ over: true }); },
          onDragLeave: function () { self.setState({ over: false }); },
          onDrop: function (e) { e.preventDefault(); self.setState({ over: false }); self.add(e.dataTransfer.files); },
          style: { display: 'block', border: '2px dashed ' + (st.over ? '#3a69c7' : '#b9c0cc'), background: st.over ? '#eef3fd' : '#f7f8fa', borderRadius: '10px', padding: '22px', textAlign: 'center', cursor: st.busy ? 'progress' : 'pointer', fontSize: '15px', color: '#313d3e' }
        },
          h('input', { type: 'file', accept: 'image/*', multiple: true, disabled: st.busy, style: { display: 'none' }, onChange: function (e) { self.add(e.target.files); e.target.value = ''; } }),
          st.busy
            ? h('span', null, 'Загружаю фото: ' + st.done + ' из ' + st.total + '…')
            : h('span', null, h('b', null, 'Добавить фотографии'), ' — выберите сразу несколько файлов или перетащите их сюда')
        ),
        this.wmToggle(),
        st.err ? h('p', { style: { color: '#b3261e', fontSize: '13px', margin: '8px 0 0' } }, st.err) : null,
        st.warn ? h('p', { style: { color: '#8a5a00', fontSize: '13px', margin: '8px 0 0' } }, st.warn) : null,
        h('p', { style: { fontSize: '13px', color: '#5e6470', margin: '10px 0' } },
          list.length ? 'Фото в альбоме: ' + list.length + '. Порядок меняется стрелками, лишнее — крестиком.' : 'В альбоме пока нет фото.'),
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(120px,1fr))', gap: '10px' } },
          list.map(function (p, idx) {
            return h('div', { key: p.src + idx, style: { border: '1px solid #dfe3ea', borderRadius: '8px', overflow: 'hidden', background: '#fff' } },
              h('img', { src: src(p), alt: '', style: { display: 'block', width: '100%', height: '90px', objectFit: 'cover', background: '#e9ecf1' } }),
              h('div', { style: { display: 'flex', justifyContent: 'space-between', padding: '4px' } },
                h('button', { type: 'button', style: btn, title: 'Левее', 'aria-label': 'Переместить левее', onClick: function () { self.move(idx, -1); } }, '←'),
                h('button', { type: 'button', style: btn, title: 'Правее', 'aria-label': 'Переместить правее', onClick: function () { self.move(idx, 1); } }, '→'),
                h('button', { type: 'button', style: Object.assign({}, btn, { color: '#b3261e' }), title: 'Убрать из альбома', 'aria-label': 'Убрать фото из альбома', onClick: function () { self.remove(idx); } }, '✕')
              )
            );
          })
        )
      );
    },
  }, wmMixin));
  var PhotosPreview = function (props) {
    return h('div', null, toArr(props.value).map(function (p, i) { return h('img', { key: i, src: look(p.thumb || p.src), style: { width: '80px', marginRight: '4px' } }); }));
  };
  CMS.registerWidget('photos', PhotosControl, PhotosPreview);

  /* ---------- «photo» — одно фото (обложка и фото проекта) ----------
   * Замена стандартного виджета «image» там, где нужен водяной знак. Почему свой виджет, а не перехват
   * библиотеки медиафайлов Decap: перехват опирается на внутренности Decap и сломается при обновлении,
   * а свой виджет пользуется только открытым API (onChange, onPersistMedia, getAsset).
   * Значение — та же строка-путь, что у «image» (/img/uploads/имя.jpg), поэтому старые записи
   * открываются без потерь, а сайт читает поле как раньше. Миниатюра не нужна: в проектах её нет. */
  function previewUrl(props, path) {
    if (!path) return '';
    if (BLOBS[path]) return BLOBS[path];
    try {
      var a = props.getAsset && props.getAsset(path, props.field); var u = a && a.toString();
      if (u) return u;
    } catch (e) {}
    return path;
  }
  var PhotoControl = createClass(Object.assign({
    getInitialState: function () { return { busy: false, err: '', warn: '', over: false, wm: null, broken: false }; },
    value: function () { var v = this.props.value; return typeof v === 'string' ? v : v ? String(v) : ''; },
    pick: function (files) {
      var self = this, props = this.props;
      var f = Array.prototype.filter.call(files || [], function (x) { return /^image\//.test(x.type) || /\.(jpe?g|png|webp|heic)$/i.test(x.name); })[0];
      if (!f || this.state.busy) return;
      var stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      var title = '';
      try { title = props.entry && props.entry.getIn(['data', 'title']); } catch (e) {}
      var name = 'foto-' + stamp + '-' + (slug(title) || 'foto') + '-' + Math.random().toString(36).slice(2, 6) + '.jpg';
      var path = publicFolder(props) + '/' + name;
      this.setState({ busy: true, err: '', warn: '' });
      this.wmReady().then(logoFor).then(function (r) {
        if (r.warn && self._alive) self.setState({ warn: WM_WARN });
        return loadBitmap(f).then(function (bmp) { var p = shrink(bmp, MAX, name, r.logo); freeBitmap(bmp); return p; });
      }).then(function (file) {
        return props.onPersistMedia(file, { field: props.field }).then(function () {
          BLOBS[path] = URL.createObjectURL(file);
          props.onChange(path);
          if (self._alive) self.setState({ broken: false });
        });
      }).catch(function () {
        if (self._alive) self.setState({ err: 'Не удалось обработать «' + f.name + '». Если это HEIC с iPhone — сохраните фото как JPEG.' });
      }).then(function () {
        if (self._alive) self.setState({ busy: false });
      });
    },
    render: function () {
      var self = this, st = this.state, props = this.props, v = this.value();
      var btn = { border: '1px solid #c9ccd4', background: '#fff', borderRadius: '6px', cursor: 'pointer', fontSize: '14px', padding: '6px 12px', minHeight: '34px' };
      var input = h('input', { type: 'file', accept: 'image/*', disabled: st.busy, style: { display: 'none' }, onChange: function (e) { self.pick(e.target.files); e.target.value = ''; } });
      var drop = {
        onDragOver: function (e) { e.preventDefault(); if (!st.over) self.setState({ over: true }); },
        onDragLeave: function () { self.setState({ over: false }); },
        onDrop: function (e) { e.preventDefault(); self.setState({ over: false }); self.pick(e.dataTransfer.files); },
      };
      var busyText = h('span', null, 'Загружаю фото…');
      return h('div', { className: props.classNameWrapper, style: { padding: '14px' } },
        v
          ? h('div', Object.assign({ style: { display: 'flex', gap: '14px', alignItems: 'flex-start', flexWrap: 'wrap', outline: st.over ? '2px dashed #3a69c7' : 'none', borderRadius: '8px' } }, drop),
              st.broken
                ? h('div', { style: { width: '200px', height: '130px', borderRadius: '8px', background: '#e9ecf1', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', color: '#5e6470', textAlign: 'center', padding: '8px' } }, 'Превью пока не видно — фото появится после публикации')
                : h('img', { src: previewUrl(props, v), alt: '', onError: function () { self.setState({ broken: true }); }, style: { display: 'block', width: '200px', height: '130px', objectFit: 'cover', borderRadius: '8px', background: '#e9ecf1' } }),
              h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
                st.busy ? busyText : h('label', { style: Object.assign({}, btn, { display: 'inline-block' }) }, input, 'Заменить фото'),
                h('button', { type: 'button', disabled: st.busy, style: Object.assign({}, btn, { color: '#b3261e' }), onClick: function () { self.setState({ broken: false }); props.onChange(''); } }, 'Убрать фото'),
                h('span', { style: { fontSize: '12px', color: '#5e6470', wordBreak: 'break-all', maxWidth: '260px' } }, v.split('/').pop())
              )
            )
          : h('label', Object.assign({
              style: { display: 'block', border: '2px dashed ' + (st.over ? '#3a69c7' : '#b9c0cc'), background: st.over ? '#eef3fd' : '#f7f8fa', borderRadius: '10px', padding: '20px', textAlign: 'center', cursor: st.busy ? 'progress' : 'pointer', fontSize: '15px', color: '#313d3e' }
            }, drop),
              input,
              st.busy ? busyText : h('span', null, h('b', null, 'Выбрать фото'), ' — или перетащите его сюда')
            ),
        this.wmToggle(),
        st.err ? h('p', { style: { color: '#b3261e', fontSize: '13px', margin: '8px 0 0' } }, st.err) : null,
        st.warn ? h('p', { style: { color: '#8a5a00', fontSize: '13px', margin: '8px 0 0' } }, st.warn) : null
      );
    },
  }, wmMixin));
  var PhotoPreview = function (props) {
    var v = typeof props.value === 'string' ? props.value : '';
    return v ? h('img', { src: previewUrl(props, v), alt: '', style: { maxWidth: '100%' } }) : null;
  };
  CMS.registerWidget('photo', PhotoControl, PhotoPreview);

  /* ---------- Предпросмотр в стилях сайта ---------- */
  CMS.registerPreviewStyle('/admin/preview.css');
  var MONTHS = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
  function fmt(d) {
    var m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : '';
  }
  function asset(props, path) {
    if (!path) return '';
    if (BLOBS[path]) return BLOBS[path];
    var a = props.getAsset(path); var u = a && a.toString();
    return u && u.indexOf('blob:') === 0 ? u : path;
  }

  function PostPreview(section) {
    return function (props) {
      var d = props.entry.get('data');
      var title = d.get('title') || 'Без заголовка', cover = d.get('cover');
      return h('main', null,
        h('section', { className: 'page-hero' },
          h('div', { className: 'w' },
            h('nav', { className: 'crumbs' }, h('span', null, h('a', null, 'Главная'), h('i', null, '/')), h('span', null, h('a', null, section), h('i', null, '/')), h('span', null, title)),
            h('p', { className: 'lbl' }, d.get('rubric') || section),
            h('h1', { className: 'h t-h1 page-h1' }, title),
            d.get('excerpt') ? h('p', { className: 'page-lead' }, d.get('excerpt')) : null,
            h('div', { className: 'meta' },
              d.get('date') ? h('span', null, fmt(d.get('date'))) : null,
              d.get('rubric') ? h('a', null, d.get('rubric')) : null,
              d.get('source') ? h('span', null, 'По материалам: ' + d.get('source')) : null),
            cover ? h('div', { className: 'ph cover' }, h('img', { src: asset(props, cover), alt: '' })) : null
          )
        ),
        h('section', null, h('div', { className: 'w sec-sm g-article' },
          h('article', { className: 'prose' }, props.widgetFor('body')),
          h('aside', { className: 'aside' })
        ))
      );
    };
  }
  CMS.registerPreviewTemplate('publikatsii', PostPreview('Публикации'));
  CMS.registerPreviewTemplate('sobytiya', PostPreview('События'));

  function albums(props, list) {
    return toArr2(list).map(function (a, i) {
      return h('div', { className: 'gal-album', key: i },
        h('div', { className: 'gal-head' }, h('h3', { className: 'h' }, a.title || 'Объект без названия'), a.text ? h('p', null, a.text) : null),
        h('div', { className: 'gal-grid' }, toArr(a.photos).map(function (p, j) {
          return h('a', { key: j }, h('div', { className: 'ph' }, h('img', { src: asset(props, p.thumb || p.src), alt: '' })));
        }))
      );
    });
  }
  function toArr2(v) { if (!v) return []; return v.toJS ? v.toJS() : v; }
  CMS.registerPreviewTemplate('galereya', function (props) {
    var d = props.entry.get('data');
    var groups = toArr2(d.get('groups'));
    return h('main', null,
      h('section', { className: 'page-hero' }, h('div', { className: 'w' },
        h('p', { className: 'lbl' }, 'Галерея'),
        h('h1', { className: 'h t-h1 page-h1' }, d.get('title') || 'Новый раздел'))),
      h('section', null, h('div', { className: 'w sec-sm' },
        h('div', { className: 'gal-group' }, albums(props, d.get('albums'))),
        groups.map(function (g, i) {
          return h('div', { className: 'gal-group', key: 'g' + i }, h('h2', { className: 'h t-h3', style: { margin: '0 0 32px' } }, g.title), albums(props, g.albums));
        })
      ))
    );
  });
})();
