(() => {
  const T = window.THREE;
  const canvas = document.querySelector('#street');
  const film = document.querySelector('#film');
  const screen = document.querySelector('.screen');
  const playback = document.querySelector('#playback');
  const still = document.querySelector('#still');
  const action = document.querySelector('#action');
  const progress = document.querySelector('#progress');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-aspect-ratio: 3/4)');
  const duration = 7.4;

  // Time, camera X/Y/Z, pan left from the street axis, tilt up, vertical field of view.
  const desktop = [
    [0, -1.38, 1.58, 2.20, 1.33, -.015, 49],
    [.85, -1.13, 1.57, 2.53, 1.17, .026, 49],
    [2.3, -.62, 1.66, 3.78, .93, .060, 50],
    [4.2, -.12, 1.81, 6.1, .49, .068, 51],
    [5.9, .19, 1.91, 8.22, .140, .096, 51],
    [duration, .28, 1.93, 9.11, .068, .096, 51]
  ];
  const portrait = [
    [0, -1.00, 1.58, 2.33, 1.57, -.028, 62],
    [.85, -.78, 1.61, 2.73, 1.29, .006, 63],
    [2.3, -.32, 1.71, 4.26, .83, .088, 64],
    [4.2, .05, 1.92, 7.16, .40, .065, 68],
    [5.9, .20, 2.05, 10.57, .092, .004, 72],
    [duration, .31, 2.11, 12, .029, -.029, 72]
  ];
  let renderer;
  let world;
  let state = 'ready';
  let time = 0;
  let airTime = 0;
  let previous = null;
  let request = 0;
  let ambient = !reduced.matches;
  let usingFilm = false;
  let filmPosition = 0;
  const camera = T && new T.PerspectiveCamera(50, 1, 0.075, 76);
  const scene = T && new T.Scene();

  function poseAt(frames, seconds) {
    if (seconds >= duration) return frames.at(-1).slice(1);
    const i = frames.findIndex((frame, index) => index > 0 && frame[0] > seconds) - 1;
    const before = frames[Math.max(0, i - 1)];
    const left = frames[i];
    const right = frames[i + 1];
    const after = frames[Math.min(frames.length - 1, i + 2)];
    const span = right[0] - left[0];
    const t = (seconds - left[0]) / span;
    const t2 = t * t;
    const t3 = t2 * t;
    return left.slice(1).map((a, coordinate) => {
      const k = coordinate + 1;
      const b = right[k];
      const fromSlope = (b - before[k]) / (right[0] - before[0]) * span;
      const toSlope = right === after ? 0 : (after[k] - a) / (after[0] - left[0]) * span;
      return (2*t3 - 3*t2 + 1)*a + (t3 - 2*t2 + t)*fromSlope
        + (-2*t3 + 3*t2)*b + (t3 - t2)*toSlope;
    });
  }

  function render() {
    const wide = poseAt(desktop, time);
    const tall = poseAt(portrait, time);
    const blend = T.MathUtils.smoothstep(1 / camera.aspect, .88, 1.48);
    const [x,y,z,pan,tilt,fov] = wide.map((value, i) => T.MathUtils.lerp(value, tall[i], blend));
    camera.position.set(x,y,z);
    const horizontal = Math.cos(tilt);
    camera.lookAt(x - Math.sin(pan) * horizontal, y + Math.sin(tilt), z - Math.cos(pan) * horizontal);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    world.animate(airTime);
    renderer.render(scene, camera);
  }

  function resize() {
    const width = screen.clientWidth;
    const height = screen.clientHeight;
    if (!width || !height) return;
    const resolutionLimit = Math.sqrt(1700000 / (width * height));
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.55, resolutionLimit));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    render();
  }

  function reflectState() {
    screen.dataset.state = state;
    const label = {playing: '暂停', paused: '继续播放', settled: '重播'}[state];
    action.textContent = label;
    playback.setAttribute('aria-label', label);
    still.hidden = state === 'settled' && (reduced.matches || usingFilm);
    still.textContent = state === 'settled' ? (ambient ? '静止街景' : '恢复雨景') : '看定帧';
  }

  function queue() {
    if (!request && !document.hidden && (state === 'playing' || (state === 'settled' && ambient))) {
      request = requestAnimationFrame(advance);
    }
  }

  function advance(now) {
    request = 0;
    const elapsed = previous === null ? 0 : (now - previous) / 1000;
    previous = now;
    if (state === 'playing') {
      time = Math.min(time + elapsed, duration);
      airTime = time;
      progress.style.setProperty('--progress', time / duration);
      if (time >= duration) {
        state = 'settled';
        ambient = !reduced.matches;
        reflectState();
      }
    } else if (state === 'settled' && ambient) {
      airTime += elapsed;
    }
    render();
    queue();
  }

  function settle() {
    time = duration;
    airTime = duration;
    ambient = false;
    state = 'settled';
    progress.style.setProperty('--progress', 1);
    reflectState();
    render();
  }

  function togglePlayback() {
    previous = null;
    if (state === 'playing') {
      state = 'paused';
      cancelAnimationFrame(request);
      request = 0;
    } else {
      if (state === 'settled') {
        time = 0;
        airTime = 0;
        progress.style.setProperty('--progress', 0);
      }
      state = 'playing';
      render();
    }
    reflectState();
    queue();
  }

  function stopWithPoster() {
    cancelAnimationFrame(request);
    request = 0;
    state = 'fallback';
    canvas.hidden = true;
    film.hidden = true;
    screen.dataset.state = state;
    document.querySelector('#fallback').hidden = false;
  }

  function loadFilm(position) {
    filmPosition = position;
    const frame = narrow.matches ? 'portrait' : 'landscape';
    film.poster = 'assets/' + frame + '-opening.webp';
    film.src = 'assets/' + frame + '.mp4';
    if (state === 'playing') playFilm();
  }

  function playFilm() {
    film.hidden = false;
    film.play().catch(error => {
      if (error.name !== 'NotAllowedError') return;
      state = 'paused';
      reflectState();
    });
  }

  function settleFilm() {
    film.pause();
    film.hidden = true;
    state = 'settled';
    progress.style.setProperty('--progress', 1);
    reflectState();
  }

  function startFilm() {
    cancelAnimationFrame(request);
    request = 0;
    usingFilm = true;
    canvas.hidden = true;
    const wasSettled = reduced.matches || state === 'settled';
    state = wasSettled ? 'settled' : state === 'paused' ? 'paused' : 'playing';
    loadFilm(time);
    if (wasSettled) settleFilm();
    else {
      film.hidden = false;
      reflectState();
    }
  }

  try {
    const context = T && canvas.getContext('webgl2', {antialias: true, alpha: false, depth: true});
    if (context) {
      renderer = new T.WebGLRenderer({canvas, context});
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      world = buildStreet(T, scene);
      state = 'playing';
      if (reduced.matches) settle();
      else reflectState();
      resize();
      queue();
    } else {
      startFilm();
    }
  } catch {
    startFilm();
  }

  window.addEventListener('resize', () => {
    if (!usingFilm) resize();
  });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    startFilm();
  });
  film.addEventListener('error', stopWithPoster);
  film.addEventListener('loadedmetadata', () => {
    film.currentTime = Math.min(filmPosition, film.duration);
  });
  film.addEventListener('timeupdate', () => {
    if (state !== 'settled' && film.duration) progress.style.setProperty('--progress', film.currentTime / film.duration);
  });
  film.addEventListener('ended', settleFilm);
  narrow.addEventListener('change', () => {
    if (usingFilm && state !== 'fallback') loadFilm(film.readyState ? film.currentTime : filmPosition);
  });
  playback.addEventListener('click', () => {
    if (!usingFilm) {
      togglePlayback();
      return;
    }
    if (state === 'playing') {
      film.pause();
      state = 'paused';
    } else {
      if (state === 'settled') {
        film.currentTime = 0;
        filmPosition = 0;
        progress.style.setProperty('--progress', 0);
      }
      state = 'playing';
      playFilm();
    }
    reflectState();
  });
  still.addEventListener('click', () => {
    if (usingFilm) {
      settleFilm();
      return;
    }
    if (state === 'settled') {
      ambient = !ambient;
      previous = null;
      reflectState();
      queue();
    } else {
      cancelAnimationFrame(request);
      request = 0;
      settle();
    }
  });
  reduced.addEventListener('change', event => {
    if (event.matches && state !== 'fallback') {
      if (usingFilm) {
        settleFilm();
        return;
      }
      cancelAnimationFrame(request);
      request = 0;
      settle();
    } else if (state === 'settled') {
      reflectState();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (usingFilm) return;
    if (document.hidden) {
      cancelAnimationFrame(request);
      request = 0;
      previous = null;
    } else {
      queue();
    }
  });
})();
