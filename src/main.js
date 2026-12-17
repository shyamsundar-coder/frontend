
import * as THREE from 'three';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import './hardware-checker.js';

gsap.registerPlugin(ScrollTrigger);

// ==========================================
// 0. SETTINGS PANEL & PERSISTENCE
// ==========================================
const SETTINGS_STORAGE_KEY = 'rigforge_settings_v1';

const DEFAULT_RIGFORGE_SETTINGS = {
  motion: true,
  skipIntro: false,
  compact: false,
  gst: true,
};

function loadRigforgeSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_RIGFORGE_SETTINGS };
    return { ...DEFAULT_RIGFORGE_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_RIGFORGE_SETTINGS };
  }
}

function saveRigforgeSettings(nextSettings) {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(nextSettings));
  } catch {
    // Ignore storage errors
  }
}

let rigforgeSettings = loadRigforgeSettings();

function applyRigforgeSettings(settings, { updateScroll = true } = {}) {
  document.documentElement.dataset.rfMotion = settings.motion ? 'on' : 'off';
  document.body.classList.toggle('rf-compact-ui', Boolean(settings.compact));
  document.body.classList.toggle('rf-show-gst', Boolean(settings.gst));

  const introEl = document.querySelector('#intro-screen');
  const introVid = document.querySelector('#intro-video');

  if (settings.skipIntro && introEl) {
    introEl.classList.add('intro-hidden');
    if (introVid) introVid.pause();

    setTimeout(() => {
      if (introEl.classList.contains('intro-hidden')) {
        introEl.style.display = 'none';
      }
    }, 1050);
  }

  if (!settings.motion) {
    if (video) video.pause();
    if (renderer) renderer.render(scene, camera);
  } else if (updateScroll) {
    ScrollTrigger.refresh();
  }

  window.dispatchEvent(
    new CustomEvent('rigforge:settings-change', {
      detail: { ...settings },
    })
  );
}

// ==========================================
// 0B. DISMISS INTRO VIDEO
// ==========================================
function hideIntroScreen() {
  const introEl = document.querySelector('#intro-screen');
  const introVid = document.querySelector('#intro-video');

  if (!introEl) return;

  introEl.classList.add('intro-hidden');

  if (introVid) introVid.pause();

  setTimeout(() => {
    if (introEl.classList.contains('intro-hidden')) {
      introEl.style.display = 'none';
    }
  }, 1050);
}

const introScreenEl = document.querySelector('#intro-screen');
const introVideoEl = document.querySelector('#intro-video');

if (rigforgeSettings.skipIntro) {
  hideIntroScreen();
} else if (introVideoEl) {
  introVideoEl.addEventListener('ended', hideIntroScreen, { once: true });
  introVideoEl.addEventListener('error', hideIntroScreen, { once: true });
  introScreenEl?.addEventListener('click', hideIntroScreen, { once: true });

  setTimeout(hideIntroScreen, 7000);
} else {
  hideIntroScreen();
}

// ==========================================
// 1. RESPONSIVE LENIS + GSAP SCROLLTRIGGER
// ==========================================
const lenis = new Lenis({
  lerp: 0.14,
  smoothWheel: true,
});

lenis.on('scroll', ScrollTrigger.update);

gsap.ticker.add((time) => {
  lenis.raf(time * 1000);
});

gsap.ticker.lagSmoothing(0);

document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
  anchor.addEventListener('click', (e) => {
    const targetId = anchor.getAttribute('href');

    if (targetId && targetId.length > 1) {
      e.preventDefault();
      lenis.scrollTo(targetId);
    }
  });
});

// ==========================================
// 2. THREE.JS SCENE, CAMERA & RENDERER
// ==========================================
const canvas = document.querySelector('#webgl');
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.1,
  100
);

camera.position.set(0, 0, 6);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  alpha: true,
  powerPreference: 'high-performance',
});

renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

// ==========================================
// 3. GLOWING PARTICLES
// ==========================================
const particleCount = 420;
const positions = new Float32Array(particleCount * 3);
const colors = new Float32Array(particleCount * 3);

const purple = new THREE.Color(0xc084fc);
const cyan = new THREE.Color(0x38bdf8);

for (let i = 0; i < particleCount; i++) {
  const i3 = i * 3;

  positions[i3] = (Math.random() - 0.5) * 12;
  positions[i3 + 1] = (Math.random() - 0.5) * 8;
  positions[i3 + 2] = (Math.random() - 0.5) * 6;

  const col = purple.clone().lerp(cyan, Math.random());

  colors[i3] = col.r;
  colors[i3 + 1] = col.g;
  colors[i3 + 2] = col.b;
}

const particleGeometry = new THREE.BufferGeometry();

particleGeometry.setAttribute(
  'position',
  new THREE.BufferAttribute(positions, 3)
);

particleGeometry.setAttribute(
  'color',
  new THREE.BufferAttribute(colors, 3)
);

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;

  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);

  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.4, 'rgba(216, 180, 254, 0.85)');
  grad.addColorStop(1, 'rgba(168, 85, 247, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 32);

  return new THREE.CanvasTexture(c);
}

const baseOpacity = 0.75;
const baseSize = 0.15;

const particleMaterial = new THREE.PointsMaterial({
  size: baseSize,
  map: makeGlowTexture(),
  vertexColors: true,
  transparent: true,
  opacity: baseOpacity,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});

const particles = new THREE.Points(particleGeometry, particleMaterial);
scene.add(particles);

// ==========================================
// 4. IMPROVED SCROLL-SCRUBBED VIDEO
// ==========================================
const video = document.querySelector('#scroll-video');

const videoState = { progress: 0 };

let isVideoSeeking = false;
let pendingVideoTime = null;
let seekTimer = null;
let lastVideoUpdate = 0;

function updateScrollVideo() {
  if (!rigforgeSettings.motion) return;
  if (!video || video.readyState < 2) return;

  const duration = video.duration;

  if (!Number.isFinite(duration) || duration <= 0) return;

  pendingVideoTime = Math.max(
    0,
    Math.min(duration - 0.05, videoState.progress * duration)
  );

  processVideoSeek();
}

function processVideoSeek() {
  if (!video || isVideoSeeking || pendingVideoTime === null) return;

  const elapsed = performance.now() - lastVideoUpdate;

  if (elapsed < 120) {
    clearTimeout(seekTimer);
    seekTimer = setTimeout(processVideoSeek, 120 - elapsed);
    return;
  }

  const target = pendingVideoTime;

  if (Math.abs(video.currentTime - target) < 0.15) {
    pendingVideoTime = null;
    return;
  }

  pendingVideoTime = null;
  isVideoSeeking = true;
  lastVideoUpdate = performance.now();

  video.currentTime = target;
}

if (video) {
  video.addEventListener('seeked', () => {
    isVideoSeeking = false;
    processVideoSeek();
  });
}

function initVideoScrub() {
  if (!video) return;

  video.pause();

  gsap.to(videoState, {
    progress: 1,
    ease: 'none',
    scrollTrigger: {
      trigger: 'main',
      start: 'top top',
      end: 'bottom bottom',
      scrub: 0.3,
      onUpdate: updateScrollVideo,
    },
  });
}

if (video) {
  if (video.readyState >= 1) {
    initVideoScrub();
  } else {
    video.addEventListener('loadedmetadata', initVideoScrub, {
      once: true,
    });
  }
}

// APPLY SAVED SETTINGS AFTER VIDEO AND THREE.JS INITIALIZATION
applyRigforgeSettings(rigforgeSettings, { updateScroll: false });

// ==========================================
// 5. EXPAND & GLOW BRIGHTER ON INTERNALS
// ==========================================
const burst = { amount: 0 };
const internalsSection = document.querySelector('#internals-strip');

function applyParticleBurst() {
  particles.scale.setScalar(1 + burst.amount * 0.9);
  particleMaterial.opacity = Math.min(1, baseOpacity + burst.amount * 0.25);
  particleMaterial.size = baseSize + burst.amount * 0.12;
}

if (internalsSection) {
  gsap
    .timeline({
      scrollTrigger: {
        trigger: internalsSection,
        start: 'top bottom',
        end: 'bottom top',
        scrub: 0.25,
      },
    })
    .to(burst, {
      amount: 1,
      duration: 0.5,
      ease: 'power2.out',
      onUpdate: applyParticleBurst,
    })
    .to(burst, {
      amount: 0,
      duration: 0.5,
      ease: 'power2.in',
      onUpdate: applyParticleBurst,
    });
}

gsap.utils.toArray('.band').forEach((section) => {
  const content = section.querySelectorAll(
    '.floating-copy, .catalog-topbar, .clean-spec-list, .store-grid'
  );

  if (!content.length) return;

  gsap.fromTo(
    content,
    {
      y: 45,
      opacity: 0,
      filter: 'blur(5px)',
    },
    {
      y: 0,
      opacity: 1,
      filter: 'blur(0px)',
      duration: 1.8,
      stagger: 0.3,
      ease: 'power2.out',
      scrollTrigger: {
        trigger: section,
        start: 'top 80%',
        toggleActions: 'play none none reverse',
      },
    }
  );
});

ScrollTrigger.batch('.product-card', {
  start: 'top 92%',
  onEnter: (elements) => {
    gsap.fromTo(
      elements,
      { y: 35, opacity: 0, scale: 0.97 },
      {
        y: 0,
        opacity: 1,
        scale: 1,
        duration: 1.2,
        stagger: 0.2,
        ease: 'power2.out',
        overwrite: true,
      }
    );
  },
});

// ==========================================
// CINEMATIC PARALLAX MOVEMENT
// ==========================================
gsap.utils.toArray('.band').forEach((section) => {
  const content = section.querySelector('.floating-copy');

  if (!content) return;

  gsap.to(content, {
    y: -65,
    ease: 'none',
    scrollTrigger: {
      trigger: section,
      start: 'top bottom',
      end: 'bottom top',
      scrub: 1.5,
    },
  });
});

// ==========================================
// INTERACTIVE 3D MOUSE TILT
// ==========================================
document.addEventListener('pointermove', (event) => {
  if (!rigforgeSettings.motion) return;

  const card = event.target.closest('.item-tile');
  if (!card) return;

  const rect = card.getBoundingClientRect();

  const x = (event.clientX - rect.left) / rect.width;
  const y = (event.clientY - rect.top) / rect.height;

  const rotateY = (x - 0.5) * 10;
  const rotateX = (0.5 - y) * 10;

  gsap.to(card, {
    rotateX,
    rotateY,
    duration: 0.35,
    ease: 'power2.out',
    overwrite: true,
  });
});

document.addEventListener('pointerout', (event) => {
  const card = event.target.closest('.item-tile');

  if (!card || card.contains(event.relatedTarget)) return;

  gsap.to(card, {
    rotateX: 0,
    rotateY: 0,
    duration: 0.6,
    ease: 'power3.out',
    overwrite: true,
  });
});

// ==========================================
// RIGFORGE NEON CURSOR
// ==========================================
const cursorGlow = document.createElement('div');
cursorGlow.className = 'cursor-glow';
document.body.appendChild(cursorGlow);

const moveGlowX = gsap.quickTo(cursorGlow, 'left', {
  duration: 0.35,
  ease: 'power3.out',
});

const moveGlowY = gsap.quickTo(cursorGlow, 'top', {
  duration: 0.35,
  ease: 'power3.out',
});

if (window.matchMedia('(pointer: fine)').matches) {
  window.addEventListener('pointermove', (event) => {
    if (!rigforgeSettings.motion) {
      gsap.to(cursorGlow, { opacity: 0, duration: 0.15 });
      return;
    }

    moveGlowX(event.clientX);
    moveGlowY(event.clientY);

    gsap.to(cursorGlow, {
      opacity: 1,
      duration: 0.3,
    });
  });

  window.addEventListener('blur', () => {
    gsap.to(cursorGlow, { opacity: 0 });
  });
}

// ==========================================
// 6. CATALOG, SPECS MODAL & TRANSACTION ENGINE
// ==========================================

const makeFallbackImg = (label) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
      <rect width="120" height="120" rx="14" fill="#11111d"/>
      <text x="60" y="65" text-anchor="middle" fill="#c10ccb" font-family="sans-serif" font-size="13" font-weight="bold">${label}</text>
    </svg>`
  );

let products = [
  {
    id: 'joy-01',
    cat: 'joysticks',
    tag: 'Joystick • Hall Effect',
    name: 'Apex Pro Wireless RGB Gamepad',
    spec: 'Zero-drift Hall joysticks, 1000Hz polling, PC/Android/iOS',
    fullSpecs: [
      'Hall-effect sticks and triggers to prevent stick drift',
      '1000Hz wired and 2.4GHz wireless polling rate',
      'Compatible with Windows PC, Android, and iOS devices',
      'Customizable RGB lighting and rear macro paddles',
      'Verified warranty & sealed box dispatch',
    ],
    price: 4499,
    mrp: 6999,
    rating: '4.7',
    img: '/images/joy-01.jpg',
    fallback: '/images/joy-01.jpg'
  },
  {
    id: 'joy-02',
    cat: 'joysticks',
    tag: 'Flight & Sim Joystick',
    name: 'AeroStrike HOTAS Throttle & Stick',
    spec: 'Dual-axis magnetic sensors, programmable macro buttons',
    fullSpecs: [
      'Dual-axis magnetic sensors for high-precision flight control',
      'Dedicated throttle quadrant with programmable macro buttons',
      'Plug-and-play USB connection for flight and space simulators',
      'Weighted desktop base for stability during maneuvers',
      'Verified warranty & sealed box dispatch',
    ],
    price: 8999,
    mrp: 12499,
    rating: '4.6',
    img: '/images/joy-02.jpg',
    fallback: '/images/joy-02.jpg'
  },
  {
    id: 'mon-03',
    cat: 'monitors',
    tag: '27" QHD Monitor',
    name: 'Nitro 27" 240Hz Fast IPS Gaming Monitor',
    spec: '2560x1440, 0.5ms response, HDR400, G-Sync Compatible',
    fullSpecs: [
      '27-inch QHD (2560x1440) Fast IPS panel with wide viewing angles',
      'Up to 240Hz refresh rate and 0.5ms response time',
      'HDR400 support and G-Sync / Adaptive-Sync compatibility',
      'DisplayPort and HDMI inputs with tilt/height ergonomics',
      'Verified warranty & sealed box dispatch',
    ],
    price: 24999,
    mrp: 34999,
    rating: '4.8',
    img: '/images/mon-03.jpg',
    fallback: '/images/mon-03.jpg'
  },
  {
    id: 'mou-01',
    cat: 'peripherals',
    tag: 'Esports Mouse',
    name: 'Viper Ultralight 54g Wireless Mouse',
    spec: '30K DPI sensor, optical switches, 90-hr battery',
    fullSpecs: [
      'Ultralight 54g chassis built for fast esports flicks',
      'High-precision optical sensor up to 30,000 DPI',
      'Fast-actuating optical switches and low-latency wireless',
      'Up to 90 hours battery life with USB-C charging',
      'Verified warranty & sealed box dispatch',
    ],
    price: 6999,
    mrp: 9999,
    rating: '4.7',
    img: '/images/mou-01.jpg',
    fallback: '/images/mou-01.jpg'
  },
  {
    id: 'head-01',
    cat: 'peripherals',
    tag: 'Wireless Headset',
    name: 'Nova 7.1 Spatial Tri-Mode Headset',
    spec: '50mm drivers, AI clear-cast mic, low-latency 2.4GHz USB-C',
    fullSpecs: [
      '50mm dynamic drivers tuned for spatial gaming audio',
      'Tri-mode connectivity: 2.4GHz USB-C dongle, Bluetooth, wired',
      'Noise-suppressing microphone for clear voice chat',
      'Cushioned ear cups for extended gaming sessions',
      'Verified warranty & sealed box dispatch',
    ],
    price: 7999,
    mrp: 11499,
    rating: '4.6',
    img: '/images/head-01.jpg',
    fallback: '/images/head-01.jpg'
  },
  {
    id: 'key-01',
    cat: 'peripherals',
    tag: 'Mechanical Keyboard',
    name: 'Cosmic Byte Arcturus 98 Tri-Mode Gasket Keyboard',
    spec: 'Hot-swappable switches, gasket mount, wired/2.4GHz/BT',
    fullSpecs: [
      '98-key compact layout with hot-swappable mechanical switch sockets',
      'Gasket-mounted plate design for cushioned typing acoustics',
      'Tri-mode connection: wired USB, 2.4GHz wireless, and Bluetooth',
      'Per-key backlighting and dedicated media/function controls',
      'Verified warranty & sealed box dispatch',
    ],
    price: 4099,
    mrp: 7999,
    rating: '4.7',
    img: '/images/key-01.jpg',
    fallback: '/images/key-01.jpg'
  },
  {
    id: 'key-02',
    cat: 'peripherals',
    tag: 'Mechanical Keyboard',
    name: 'HyperX Alloy Origins Mechanical Keyboard',
    spec: 'Aircraft-grade aluminum frame, detachable USB-C, anti-ghosting',
    fullSpecs: [
      'Full aluminum alloy body for rigid desk stability',
      'Responsive mechanical switches rated for high durability',
      '100% anti-ghosting, N-key rollover, and onboard profiles',
      'Detachable USB Type-C cable and adjustable tilt feet',
      'Verified warranty & sealed box dispatch',
    ],
    price: 7390,
    mrp: 10500,
    rating: '4.8',
    img: '/images/key-02.jpg',
    fallback: '/images/key-02.jpg'
  },
  {
    id: 'key-03',
    cat: 'peripherals',
    tag: 'Mechanical Keyboard',
    name: 'Logitech G413 SE Wired Mechanical Keyboard',
    spec: 'Tactile switches, PBT keycaps, brushed aluminum top case',
    fullSpecs: [
      'Tactile mechanical switches with clear actuation feedback',
      'Heat- and wear-resistant PBT keycaps',
      'Brushed aluminum alloy top cover with LED backlighting',
      'Anti-ghosting key matrix for simultaneous inputs',
      'Verified warranty & sealed box dispatch',
    ],
    price: 6495,
    mrp: 8999,
    rating: '4.6',
    img: '/images/key-03.jpg',
    fallback: '/images/key-03.jpg'
  },
  {
    id: 'gpu-01',
    cat: 'internals',
    tag: 'PC Internal • GPU',
    name: 'NVIDIA GeForce RTX 4070 Super 12GB OC',
    spec: 'GDDR6X, DLSS 3.5 Frame Gen, Triple-fan zero-RPM cooler',
    fullSpecs: [
      '12GB GDDR6X high-speed video memory on 192-bit bus',
      'Ray tracing and DLSS Frame Generation support',
      'Triple-fan cooler with zero-RPM quiet idle mode',
      'PCIe Gen4 interface with HDMI 2.1 and DisplayPort outputs',
      'Verified warranty & sealed box dispatch',
    ],
    price: 57999,
    mrp: 68500,
    rating: '4.9',
    img: '/images/gpu-01.jpg',
    fallback: '/images/gpu-01.jpg'
  },
  {
    id: 'AMD-01',
    cat: 'internals',
    tag: 'PC Internal • Processor',
    name: 'AMD Ryzen 7 7800X3D 8-Core CPU',
    spec: 'Up to 5.0GHz, 96MB 3D V-Cache, Socket AM5',
    fullSpecs: [
      '8 cores / 16 threads built on Zen 4 architecture for Socket AM5',
      'Large stacked 3D V-Cache pool for high gaming frame rates',
      'Up to 5.0GHz boost clock with DDR5 memory support',
      'Unlocked multiplier; requires compatible CPU cooler',
      'Verified warranty & sealed box dispatch',
    ],
    price: 35999,
    mrp: 44999,
    rating: '4.9',
    img: '/images/AMD-01.jpg',
    fallback: '/images/AMD-01.jpg'
  },
  {
    id: 'ram-01',
    cat: 'internals',
    tag: 'PC Internal • RAM',
    name: '32GB (16GBx2) DDR5 6000MHz CL30 RGB',
    spec: 'AMD EXPO & Intel XMP 3.0 ready aluminum heatsink',
    fullSpecs: [
      '32GB dual-channel kit (2x 16GB) DDR5-6000 CL30 timings',
      'One-click AMD EXPO and Intel XMP 3.0 memory profiles',
      'Aluminum heat spreader with customizable RGB bar',
      'On-die ECC for data stability under load',
      'Verified warranty & sealed box dispatch',
    ],
    price: 10299,
    mrp: 14500,
    rating: '4.8',
    img: '/images/rgb-01.jpg',
    fallback: '/images/rgb-01.jpg'
  },
  {
    id: 'tb-01',
    cat: 'internals',
    tag: 'PC Internal • NVMe SSD',
    name: '2TB PCIe Gen4 x4 M.2 NVMe SSD',
    spec: '7,450 MB/s sequential read, 5-year brand warranty',
    fullSpecs: [
      '2TB capacity in compact M.2 2280 NVMe form factor',
      'Up to 7,450 MB/s sequential read speeds over PCIe Gen4 x4',
      'Fast game asset loading and large media transfers',
      'Backed by 5-year manufacturer warranty',
      'Verified warranty & sealed box dispatch',
    ],
    price: 12499,
    mrp: 17999,
    rating: '4.8',
    img: '/images/tb-01.jpg',
    fallback: '/images/tb-01.jpg'
  },
  {
    id: 'mb-01',
    cat: 'internals',
    tag: 'PC Internal • Motherboard',
    name: 'B650E Wi-Fi 6E DDR5 ATX Motherboard',
    spec: '14+2+1 VRM power stages, PCIe 5.0 GPU & M.2 support',
    fullSpecs: [
      'ATX form factor with 14+2+1 VRM power delivery for Ryzen CPUs',
      'DDR5 dual-channel memory slots and PCIe 5.0 expansion support',
      'Onboard Wi-Fi 6E, high-speed LAN, and multiple M.2 slots',
      'Reinforced PCIe slot and rear USB connectivity',
      'Verified warranty & sealed box dispatch',
    ],
    price: 20999,
    mrp: 26999,
    rating: '4.7',
    img: '/images/mb-01.jpg',
    fallback: '/images/mb-01.jpg'
  },
  {
    id: 'case-01',
    cat: 'internals',
    tag: 'PC Internal • Cabinet',
    name: 'NZXT H5 Flow Mid Tower Cabinet',
    spec: 'ATX mid-tower, perforated front airflow, tempered glass',
    fullSpecs: [
      'ATX mid-tower chassis with perforated front intake panel',
      'Supports front radiators up to 360mm and top up to 240mm',
      'Tempered glass side panel and cable routing channels',
      'Includes pre-installed 120mm cooling fans',
      'Verified warranty & sealed box dispatch',
    ],
    price: 7710,
    mrp: 9769,
    rating: '4.7',
    img: '/images/t-01.jpg',
    fallback: '/images/t-01.jpg'
  },
  {
    id: 'case-02',
    cat: 'internals',
    tag: 'PC Internal • Cabinet',
    name: 'NZXT H6 Flow ATX Mid Tower Case',
    spec: 'Dual-chamber layout, angled airflow, panoramic glass',
    fullSpecs: [
      'Dual-chamber ATX mid-tower separating PSU and cable bay',
      'Angled front and side glass panels for GPU airflow',
      'Three angled 120mm fans included out of the box',
      'Top and side ventilation with dust filtration',
      'Verified warranty & sealed box dispatch',
    ],
    price: 10700,
    mrp: 17999,
    rating: '4.8',
    img: '/images/t-02.jpg',
    fallback: '/images/t-02.jpg'
  },
  {
    id: 'aio-01',
    cat: 'internals',
    tag: 'PC Internal • AIO Cooler',
    name: 'ARCTIC Liquid Freezer III Pro 360 AIO Cooler',
    spec: '360mm radiator, 3x 120mm fans, LGA1700/1851 & AM5/AM4',
    fullSpecs: [
      '360mm radiator paired with three 120mm PWM fans',
      'Compatible with Intel LGA1851/LGA1700 and AMD AM5/AM4 sockets',
      '450mm sleeved tubing and 38mm thick radiator',
      'Stealth non-RGB finish for clean builds',
      'Verified warranty & sealed box dispatch',
    ],
    price: 10800,
    mrp: 20599,
    rating: '4.9',
    img: '/images/aio-01.jpg',
    fallback: '/images/aio-01.jpg'
  },
  {
    id: 'rm-01',
    cat: 'internals',
    tag: 'PC Internal • PSU',
    name: 'Corsair RM1000X 1000W Modular Power Supply',
    spec: '1000W 80+ Gold, ATX 3.1 / PCIe 5.1, fully modular cables',
    fullSpecs: [
      '1000W continuous output with 80 PLUS Gold efficiency',
      'ATX 3.1 compliant with PCIe 5.1 (12+4-pin) power cabling',
      'Fully modular cables for tidy PC case routing',
      'Zero RPM fan mode for quiet operation at light loads',
      'Verified warranty & sealed box dispatch',
    ],
    price: 15440,
    mrp: 26999,
    rating: '4.9',
    img: '/images/rm-01.jpg',
    fallback: '/images/rm-01.jpg'
  },
  {
    id: 'psu-02',
    cat: 'internals',
    tag: 'PC Internal • PSU',
    name: 'MSI MAG A1000GLS PCIE5 Gold 1000W PSU',
    spec: '1000W 80+ Gold, ATX 3.1 / PCIe 5.1, full modular',
    fullSpecs: [
      '1000W ATX 3.1 power supply with 80 PLUS Gold rating',
      'Includes PCIe 5.1 16-pin connector and EPS/PCIe cables',
      'Fully modular design with 135mm FDB cooling fan',
      'Multi-rail electrical protections (OCP, OVP, OPP, SCP)',
      'Verified warranty & sealed box dispatch',
    ],
    price: 14299,
    mrp: 18999,
    rating: '4.7',
    img: '/images/rm-01.jpg',
    fallback: '/images/rm-01.jpg'
  }
];

const formatINR = (num) =>
  '₹' + Math.round(Number(num) || 0).toLocaleString('en-IN');

let activeCategory = 'all';
let searchTerm = '';
let activeModalProductId = null;
let activePageProductId = null;

let verifiedPincode = '';
let verifiedGstin = '';
let refreshTimer = null;

// IMPORTANT: Cart is declared only once in this file.
const cart = new Map();

const productGrid = document.querySelector('#product-grid');
const resultCount = document.querySelector('#result-count');
const catalogTitle = document.querySelector('#catalog-title');
const searchInput = document.querySelector('#search-input');
const catChips = document.querySelectorAll('.cat-chip');

// ==========================================
// FULL PRODUCT PAGE ELEMENTS
// ==========================================
const productPage = document.querySelector('#product-page');
const productBack = document.querySelector('#product-back');

const pageProductImg = document.querySelector('#page-product-img');
const pageProductTag = document.querySelector('#page-product-tag');
const pageProductName = document.querySelector('#page-product-name');
const pageProductRating = document.querySelector('#page-product-rating');
const pageProductDescription = document.querySelector('#page-product-description');

const pageProductPrice = document.querySelector('#page-product-price');
const pageProductMrp = document.querySelector('#page-product-mrp');
const pageProductDiscount = document.querySelector('#page-product-discount');
const pageProductSpecs = document.querySelector('#page-product-specs');

const pageAddCart = document.querySelector('#page-add-cart');
const pageBuyNow = document.querySelector('#page-buy-now');

// ==========================================
// OPEN FULL PRODUCT PAGE
// ==========================================
function openProductPage(productId) {
  const product = products.find((p) => p.id === productId);
  if (!product) return;

  activePageProductId = product.id;

  const money = (value) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(value);

  if (pageProductTag) pageProductTag.textContent = product.tag || '';
  if (pageProductName) pageProductName.textContent = product.name;
  if (pageProductRating) {
    pageProductRating.textContent = `⭐ ${product.rating || 'N/A'} Rating`;
  }
  if (pageProductDescription) {
    pageProductDescription.textContent = product.spec || '';
  }

  if (pageProductPrice) pageProductPrice.textContent = money(product.price);
  if (pageProductMrp) pageProductMrp.textContent = money(product.mrp);

  const discount =
    product.mrp > product.price
      ? Math.round((1 - product.price / product.mrp) * 100)
      : 0;

  if (pageProductDiscount) {
    pageProductDiscount.textContent = discount ? `${discount}% OFF` : '';
  }

  if (pageProductSpecs) {
    pageProductSpecs.innerHTML = '';

    (product.fullSpecs || [product.spec]).forEach((spec) => {
      const li = document.createElement('li');
      li.textContent = spec;
      pageProductSpecs.appendChild(li);
    });
  }

  productPage?.classList.add('open');
  document.body.classList.add('product-view-active');

  const display = document.querySelector('#joystick-3d-view');
  if (!display) return;

  display.innerHTML = '';
  display.classList.remove('has-img');

  requestAnimationFrame(() => {
    if (!productPage?.classList.contains('open')) return;

    const img = document.createElement('img');

    img.className = 'pp-img';
    img.alt = product.name;

    display.classList.add('has-img');

    img.src = product.img || product.fallback || '';

    img.onerror = () => {
      img.onerror = null;
      if (product.fallback) img.src = product.fallback;
    };

    display.appendChild(img);
  });

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ==========================================
// BACK TO PRODUCTS
// ==========================================
function closeProductPage() {
  productPage?.classList.remove('open');
  document.body.classList.remove('product-view-active');

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

productBack?.addEventListener('click', closeProductPage);

// ==========================================
// PRODUCT PAGE PURCHASE BUTTONS
// ==========================================
document.querySelector('#pp-cart')?.addEventListener('click', openCart);

pageAddCart?.addEventListener('click', () => {
  if (!activePageProductId) return;
  addProductToCart(activePageProductId);
});

pageBuyNow?.addEventListener('click', () => {
  if (!activePageProductId) return;

  addProductToCart(activePageProductId);
  openCart();
});

// ==========================================
// SCROLLTRIGGER REFRESH
// ==========================================
function scheduleScrollTriggerRefresh() {
  clearTimeout(refreshTimer);

  refreshTimer = setTimeout(() => {
    ScrollTrigger.refresh();
  }, 150);
}

// ==========================================
// BACKEND PRODUCT API
// ==========================================
const API_BASE_URL = 'https://rigforge-backend-1.onrender.com';

async function loadProductsFromBackend() {
  try {
    const response = await fetch(`${API_BASE_URL}/api/products`);

    if (!response.ok) {
      throw new Error(`Products API returned ${response.status}`);
    }

    const data = await response.json();

    if (!data.success || !Array.isArray(data.products)) {
      throw new Error('Invalid product API response');
    }

    const backendProducts = data.products.map((p) => ({
      id: p.id,
      cat: p.category,
      tag: p.tag || p.category,
      name: p.name,
      spec: p.description || '',
      fullSpecs: p.specifications || [],
      price: Number(p.price),
      mrp: Number(p.mrp),
      rating: String(p.rating || ''),
      img: p.image || '',
      fallback: p.fallbackImage || p.image || ''
    }));

    products.splice(0, products.length, ...backendProducts);

    console.log(
      `[RIGFORGE] Loaded ${products.length} products from backend`
    );

    renderCatalog();
    renderCart();
  } catch (error) {
    console.error('[RIGFORGE] Backend product loading failed:', error);
    console.warn(
      '[RIGFORGE] Keeping the existing local product catalogue.'
    );
  }
}

// ==========================================
// RENDER PRODUCT CATALOGUE
// ==========================================
function renderCatalog() {
  if (!productGrid) return;

  const filtered = products.filter((p) => {
    const matchesCat =
      activeCategory === 'all' || p.cat === activeCategory;

    const q = searchTerm.trim().toLowerCase();

    const matchesQuery =
      !q ||
      (p.name || '').toLowerCase().includes(q) ||
      (p.spec || '').toLowerCase().includes(q) ||
      (p.tag || '').toLowerCase().includes(q);

    return matchesCat && matchesQuery;
  });

  if (resultCount) {
    resultCount.textContent =
      `${filtered.length} item${filtered.length === 1 ? '' : 's'}`;
  }

  if (filtered.length === 0) {
    productGrid.innerHTML =
      '<p>No matching hardware found. Try another keyword.</p>';

    scheduleScrollTriggerRefresh();
    return;
  }

  productGrid.innerHTML = filtered
    .map((p) => {
      const discount =
        p.mrp > 0
          ? Math.round(((p.mrp - p.price) / p.mrp) * 100)
          : 0;

      return `
      <article class="item-tile">
        <div class="item-main item-clickable" data-open-spec="${p.id}">
          <img
            class="item-thumb"
            src="${p.img}"
            alt="${p.name}"
            loading="lazy"
            onerror="this.onerror=null;this.src='${p.fallback}';"
          />

          <div class="item-copy">
            <div class="tile-top">
              <span class="cat-label">${p.tag}</span>
              <span class="rating-pill">${p.rating} ★</span>
            </div>

            <h3>${p.name}</h3>
            <p class="item-spec">${p.spec}</p>
          </div>
        </div>

        <div>
          <div class="price-block">
            <span class="sell-price">${formatINR(p.price)}</span>
            <span class="mrp-price">${formatINR(p.mrp)}</span>
            <span class="off-tag">${discount}% off</span>
          </div>

          <p class="delivery-note">
            Free delivery •
            <span class="rf-gst-badge">GST Invoice available</span>
          </p>

          <div class="tile-actions">
            <button class="btn-cart" data-id="${p.id}" data-mode="cart">
              Add to Cart
            </button>

            <button class="btn-buy" data-id="${p.id}" data-mode="buy">
              Buy Now
            </button>

            <button class="btn-cart" data-open-spec="${p.id}">
              Specs
            </button>
          </div>
        </div>
      </article>
    `;
    })
    .join('');

  scheduleScrollTriggerRefresh();
}

// ==========================================
// CATEGORY FILTERS
// ==========================================
catChips.forEach((chip) => {
  chip.addEventListener('click', () => {
    catChips.forEach((c) => c.classList.remove('active'));

    chip.classList.add('active');
    activeCategory = chip.dataset.cat;

    if (catalogTitle) {
      catalogTitle.textContent =
        activeCategory === 'all'
          ? 'All Hardware & PC Components'
          : chip.textContent.replace(/^[^\w]+/, '');
    }

    renderCatalog();
    lenis.scrollTo('#catalog');
  });
});

// ==========================================
// CATEGORY SHORTCUTS
// ==========================================
document.querySelectorAll('.spec-row').forEach((row) => {
  row.addEventListener('click', () => {
    const targetCat = row.dataset.jump;

    const chip = document.querySelector(
      `.cat-chip[data-cat="${targetCat}"]`
    );

    if (chip) chip.click();
  });
});

// ==========================================
// SEARCH
// ==========================================
searchInput?.addEventListener('input', (e) => {
  searchTerm = e.target.value;
  renderCatalog();
});

// ==========================================
// PRODUCT GRID CLICK HANDLER
// ==========================================
productGrid?.addEventListener('click', (e) => {
  const actionBtn = e.target.closest('[data-id]');

  if (actionBtn) {
    const prodId = actionBtn.dataset.id;
    const mode = actionBtn.dataset.mode;

    addProductToCart(prodId);

    if (mode === 'buy') {
      openCart();
    }

    return;
  }

  const cardTarget = e.target.closest(
    '.item-main, [data-open-spec]'
  );

  if (cardTarget) {
    const prodId =
      cardTarget.dataset.openSpec ||
      cardTarget.closest('[data-open-spec]')?.dataset.openSpec;

    if (prodId) openProductPage(prodId);
  }
});

// ==========================================
// PRODUCT QUICK-VIEW MODAL
// ==========================================
const specModal = document.querySelector('#spec-modal');
const specBackdrop = document.querySelector('#spec-backdrop');

const specTag = document.querySelector('#spec-tag');
const specImg = document.querySelector('#spec-img');
const specRating = document.querySelector('#spec-rating');
const specTitle = document.querySelector('#spec-title');
const specSummary = document.querySelector('#spec-summary');
const specList = document.querySelector('#spec-list');

const specMrp = document.querySelector('#spec-mrp');
const specPrice = document.querySelector('#spec-price');
const specBase = document.querySelector('#spec-base');
const specGst = document.querySelector('#spec-gst');
const specSavings = document.querySelector('#spec-savings');

const specVisualStage = document.querySelector('#spec-visual-stage');
const toggleExplodedBtn = document.querySelector('#toggle-exploded-btn');

const specTabButtons = document.querySelectorAll('[data-spec-tab]');
const specPricingBox = document.querySelector('#spec-pricing-box');

function setExplodedState(exploded) {
  if (!specVisualStage || !toggleExplodedBtn) return;

  specVisualStage.classList.toggle(
    'is-exploded',
    Boolean(exploded)
  );

  toggleExplodedBtn.textContent =
    exploded ? 'Assembled View' : 'Exploded View';
}

function setSpecTab(tabName) {
  const showGstOnly = tabName === 'gst';

  specTabButtons.forEach((btn) => {
    btn.classList.toggle(
      'active',
      btn.dataset.specTab === tabName
    );
  });

  if (specList) {
    specList.style.display = showGstOnly ? 'none' : '';
  }

  if (specPricingBox) {
    specPricingBox.style.display = '';
  }
}

toggleExplodedBtn?.addEventListener('click', () => {
  const next = !specVisualStage?.classList.contains('is-exploded');
  setExplodedState(next);
});

specTabButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    setSpecTab(btn.dataset.specTab);
  });
});

function openSpecModal(productId) {
  const product = products.find((p) => p.id === productId);

  if (!product || !specModal) return;

  activeModalProductId = product.id;

  const baseValue = product.price / 1.18;
  const gstAmount = product.price - baseValue;
  const savings = Math.max(0, product.mrp - product.price);

  if (specTag) specTag.textContent = product.tag;

  if (specImg) {
    specImg.src = product.img;
    specImg.alt = product.name;

    specImg.onerror = () => {
      specImg.onerror = null;
      specImg.src = product.fallback;
    };
  }

  if (specRating) specRating.textContent = `${product.rating} ★`;
  if (specTitle) specTitle.textContent = product.name;
  if (specSummary) specSummary.textContent = product.spec;

  if (specList) {
    const points = product.fullSpecs || [product.spec];

    specList.innerHTML = '';

    points.forEach((point) => {
      const li = document.createElement('li');
      li.textContent = point;
      specList.appendChild(li);
    });
  }

  if (specMrp) specMrp.textContent = formatINR(product.mrp);
  if (specPrice) specPrice.textContent = formatINR(product.price);
  if (specBase) specBase.textContent = formatINR(baseValue);
  if (specGst) specGst.textContent = formatINR(gstAmount);
  if (specSavings) specSavings.textContent = formatINR(savings);

  setExplodedState(false);
  setSpecTab('overview');

  specModal.classList.add('open');
  specBackdrop?.classList.add('open');

  lenis.stop();
}

function closeSpecModal() {
  if (!specModal) return;

  setExplodedState(false);

  specModal.classList.remove('open');
  specBackdrop?.classList.remove('open');

  activeModalProductId = null;

  if (
    !cartDrawer?.classList.contains('open') &&
    !settingsDrawer?.classList.contains('open')
  ) {
    lenis.start();
  }
}

document.querySelector('#spec-close')?.addEventListener(
  'click',
  closeSpecModal
);

specBackdrop?.addEventListener('click', closeSpecModal);

// ==========================================
// INITIAL CATALOGUE RENDER
// ==========================================
renderCatalog();

// Load backend products after initial local catalogue render.
loadProductsFromBackend();

// ==========================================
// 7. SETTINGS DRAWER CONTROLLER
// ==========================================
const settingsToggle = document.querySelector('#settings-toggle');
const settingsDrawer = document.querySelector('#settings-drawer');
const settingsBackdrop = document.querySelector('#settings-backdrop');
const settingsClose = document.querySelector('#settings-close');
const settingsDone = document.querySelector('#settings-done');
const settingsReset = document.querySelector('#settings-reset');

const settingMotionInput = document.querySelector('#setting-motion');
const settingSkipIntroInput = document.querySelector('#setting-skip-intro');
const settingCompactInput = document.querySelector('#setting-compact');
const settingGstInput = document.querySelector('#setting-gst');

function syncSettingsInputs() {
  if (settingMotionInput) {
    settingMotionInput.checked = Boolean(rigforgeSettings.motion);
  }

  if (settingSkipIntroInput) {
    settingSkipIntroInput.checked = Boolean(rigforgeSettings.skipIntro);
  }

  if (settingCompactInput) {
    settingCompactInput.checked = Boolean(rigforgeSettings.compact);
  }

  if (settingGstInput) {
    settingGstInput.checked = Boolean(rigforgeSettings.gst);
  }
}

function openSettingsDrawer() {
  if (!settingsDrawer) return;

  syncSettingsInputs();

  settingsDrawer.classList.add('open');
  settingsBackdrop?.classList.add('open');

  settingsToggle?.setAttribute('aria-expanded', 'true');

  lenis.stop();
}

function closeSettingsDrawer() {
  if (!settingsDrawer) return;

  settingsDrawer.classList.remove('open');
  settingsBackdrop?.classList.remove('open');

  settingsToggle?.setAttribute('aria-expanded', 'false');

  const isCartOpen = Boolean(cartDrawer?.classList.contains('open'));
  const isSpecOpen = Boolean(specModal?.classList.contains('open'));

  if (!isCartOpen && !isSpecOpen) {
    lenis.start();
  }
}

function handleSettingToggle(key, checked) {
  rigforgeSettings = {
    ...rigforgeSettings,
    [key]: Boolean(checked),
  };

  saveRigforgeSettings(rigforgeSettings);
  applyRigforgeSettings(rigforgeSettings);
}

settingsToggle?.addEventListener('click', openSettingsDrawer);
settingsClose?.addEventListener('click', closeSettingsDrawer);
settingsDone?.addEventListener('click', closeSettingsDrawer);
settingsBackdrop?.addEventListener('click', closeSettingsDrawer);

settingMotionInput?.addEventListener('change', (e) =>
  handleSettingToggle('motion', e.target.checked)
);

settingSkipIntroInput?.addEventListener('change', (e) =>
  handleSettingToggle('skipIntro', e.target.checked)
);

settingCompactInput?.addEventListener('change', (e) =>
  handleSettingToggle('compact', e.target.checked)
);

settingGstInput?.addEventListener('change', (e) =>
  handleSettingToggle('gst', e.target.checked)
);

settingsReset?.addEventListener('click', () => {
  rigforgeSettings = { ...DEFAULT_RIGFORGE_SETTINGS };

  saveRigforgeSettings(rigforgeSettings);
  syncSettingsInputs();
  applyRigforgeSettings(rigforgeSettings);
});

syncSettingsInputs();

// ==========================================
// 8. RIGFORGE CART — CORRECTED
// ==========================================

// IMPORTANT:
// cart was already declared in Part 2.
// Do not declare const cart again.

// Declare cartDrawer only once.
const cartDrawer = document.querySelector('#cart-drawer');

const cartBackdrop = document.querySelector('#cart-backdrop');
const cartItemsContainer = document.querySelector('#cart-items');

const cartCloseButton = document.querySelector('#cart-close');
const cartToggleButton = document.querySelector('#cart-toggle');
const checkoutButton = document.querySelector('#checkout-btn');

const cartCountElement = document.querySelector('#cart-count');
const productPageCartCount = document.querySelector('#pp-cart-count');
const drawerCountElement = document.querySelector('#drawer-count');

const cartTotalElement = document.querySelector('#cart-total');
const cartSavingsElement = document.querySelector('#cart-savings');

// ==========================================
// OPEN CART
// ==========================================
function openCart() {
  if (!cartDrawer || !cartBackdrop) return;

  renderCart();

  cartDrawer.classList.add('open');
  cartBackdrop.classList.add('open');

  lenis.stop();
}

// ==========================================
// CLOSE CART
// ==========================================
function closeCart() {
  cartDrawer?.classList.remove('open');
  cartBackdrop?.classList.remove('open');

  const settingsOpen = Boolean(
    settingsDrawer?.classList.contains('open')
  );

  const specOpen = Boolean(
    specModal?.classList.contains('open')
  );

  if (!settingsOpen && !specOpen) {
    lenis.start();
  }
}

// ==========================================
// ADD PRODUCT TO CART
// ==========================================
function addProductToCart(productId) {
  const product = products.find((p) => p.id === productId);

  if (!product) {
    console.warn('[RIGFORGE] Product not found:', productId);
    return;
  }

  const existing = cart.get(productId);

  if (existing) {
    existing.quantity += 1;
  } else {
    cart.set(productId, {
      productId,
      quantity: 1,
    });
  }

  renderCart();
}

// ==========================================
// CHANGE CART QUANTITY
// ==========================================
function changeCartQuantity(productId, change) {
  const item = cart.get(productId);

  if (!item) return;

  item.quantity += change;

  if (item.quantity <= 0) {
    cart.delete(productId);
  }

  renderCart();
}

// ==========================================
// REMOVE CART ITEM
// ==========================================
function removeCartItem(productId) {
  cart.delete(productId);
  renderCart();
}

// ==========================================
// SAFE CART TEXT
// ==========================================
function escapeCartText(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

// ==========================================
// RENDER CART
// ==========================================
function renderCart() {
  if (!cartItemsContainer) return;

  let totalQuantity = 0;
  let subtotal = 0;
  let originalTotal = 0;

  const cartRows = [];

  cart.forEach((item, productId) => {
    const product = products.find((p) => p.id === productId);

    if (!product) return;

    const quantity = item.quantity;
    const price = Number(product.price) || 0;
    const mrp = Number(product.mrp) || price;

    totalQuantity += quantity;
    subtotal += price * quantity;
    originalTotal += mrp * quantity;

    cartRows.push(`
      <div class="cart-row">

        <div style="flex:1;min-width:0;">

          <h4>${escapeCartText(product.name)}</h4>

          <small>${formatINR(price)}</small>

          <div class="qty-box">

            <button
              type="button"
              data-cart-action="decrease"
              data-id="${escapeCartText(productId)}"
              aria-label="Decrease quantity">
              −
            </button>

            <span>${quantity}</span>

            <button
              type="button"
              data-cart-action="increase"
              data-id="${escapeCartText(productId)}"
              aria-label="Increase quantity">
              +
            </button>

          </div>

        </div>

        <div style="text-align:right;">

          <strong>${formatINR(price * quantity)}</strong>

          <button
            type="button"
            data-cart-action="remove"
            data-id="${escapeCartText(productId)}"
            style="display:block;margin-top:8px;background:none;border:0;color:#f87171;cursor:pointer;">

            Remove

          </button>

        </div>

      </div>
    `);
  });

  cartItemsContainer.innerHTML = cartRows.length
    ? cartRows.join('')
    : `
      <p style="text-align:center;color:#aaa;padding:35px 10px;">
        Your cart is empty. Add some gaming gear!
      </p>
    `;

  const savings = Math.max(0, originalTotal - subtotal);

  if (cartCountElement) {
    cartCountElement.textContent = totalQuantity;
  }

  if (productPageCartCount) {
    productPageCartCount.textContent = totalQuantity;
  }

  if (drawerCountElement) {
    drawerCountElement.textContent = totalQuantity;
  }

  if (cartTotalElement) {
    cartTotalElement.textContent = formatINR(subtotal);
  }

  if (cartSavingsElement) {
    cartSavingsElement.textContent = formatINR(savings);
  }
}

// ==========================================
// CART EVENT LISTENERS
// ==========================================
cartToggleButton?.addEventListener('click', openCart);

cartCloseButton?.addEventListener('click', closeCart);

cartBackdrop?.addEventListener('click', closeCart);

// ==========================================
// CART QUANTITY AND REMOVE EVENTS
// ==========================================
cartItemsContainer?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-cart-action]');

  if (!button) return;

  const productId = button.dataset.id;
  const action = button.dataset.cartAction;

  if (action === 'increase') {
    changeCartQuantity(productId, 1);
  } else if (action === 'decrease') {
    changeCartQuantity(productId, -1);
  } else if (action === 'remove') {
    removeCartItem(productId);
  }
});

// ==========================================
// CHECKOUT PLACEHOLDER
// ==========================================
// Payment integration is not yet configured.
// This does not create or charge a real order.
checkoutButton?.addEventListener('click', () => {
  if (cart.size === 0) {
    alert('Your cart is empty. Add a product before placing an order.');
    return;
  }

  alert(
    'Your cart is ready. Online payment and order placement will be enabled after checkout integration is configured.'
  );
});

// Initial cart display
renderCart();

// ==========================================
// 9. KEYBOARD CONTROLS
// ==========================================
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;

  if (settingsDrawer?.classList.contains('open')) {
    closeSettingsDrawer();
    return;
  }

  if (specModal?.classList.contains('open')) {
    closeSpecModal();
    return;
  }

  if (cartDrawer?.classList.contains('open')) {
    closeCart();
    return;
  }

  if (productPage?.classList.contains('open')) {
    closeProductPage();
  }
});

// ==========================================
// 10. RIGFORGE AI CHAT — SNSiHub WEBHOOK
// ==========================================
(() => {
  const webhookUrl =
    'https://api.agents.snsihub.ai/webhook/7cd11238-f493-466f-b8fe-4ae8dc75849c';

  const toggle = document.getElementById('rf-ai-toggle');
  const panel = document.getElementById('rf-ai-panel');
  const close = document.getElementById('rf-ai-close');

  const form = document.getElementById('rf-ai-form');
  const input = document.getElementById('rf-ai-input');
  const messages = document.getElementById('rf-ai-messages');

  if (!toggle || !panel || !close || !form || !input || !messages) {
    return;
  }

  toggle.addEventListener('click', () => {
    panel.hidden = !panel.hidden;

    if (!panel.hidden) {
      input.focus();
    }
  });

  close.addEventListener('click', () => {
    panel.hidden = true;
  });

  function addMessage(text, sender) {
    const message = document.createElement('div');

    message.className =
      `rf-ai-message ${sender === 'user' ? 'rf-ai-user' : 'rf-ai-bot'}`;

    message.textContent = text;

    messages.appendChild(message);
    messages.scrollTop = messages.scrollHeight;

    return message;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const userMessage = input.value.trim();

    if (!userMessage) return;

    addMessage(userMessage, 'user');

    input.value = '';

    const loadingMessage = addMessage('Thinking...', 'bot');

    const sendButton = form.querySelector('button[type="submit"]');

    if (sendButton) {
      sendButton.disabled = true;
    }

    try {
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: userMessage,
        }),
      });

      if (!response.ok) {
        throw new Error(`Request failed (${response.status})`);
      }

      const data = await response.json();

      const fullRawText = Array.isArray(data?.rawResponse?.parts)
        ? data.rawResponse.parts
            .map((part) => part?.text || '')
            .join('')
        : '';

      const reply =
        fullRawText ||
        data?.output ||
        data?.response ||
        data?.text ||
        'I received your message, but no reply was returned.';

      loadingMessage.textContent = reply;

    } catch (error) {
      loadingMessage.textContent =
        'Sorry, I could not connect right now. Please try again.';

      console.error('[RIGFORGE] AI error:', error);

    } finally {
      if (sendButton) {
        sendButton.disabled = false;
      }

      messages.scrollTop = messages.scrollHeight;
    }
  });
})();
