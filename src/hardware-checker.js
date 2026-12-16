
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const page = document.querySelector('#hardware-checker-page');
const openButton = document.querySelector('#open-compatibility-checker');
const backButton = document.querySelector('#hc-back');
const view = document.querySelector('#hardware-3d-view');

const loader = new GLTFLoader();

const names = ['motherboard', 'cpu', 'ram', 'gpu', 'cooler', 'psu'];

const previewIds = {
  motherboard: '#hc-preview-motherboard',
  cpu: '#hc-preview-cpu',
  ram: '#hc-preview-ram',
  gpu: '#hc-preview-gpu',
  cooler: '#hc-preview-cooler',
  psu: '#hc-preview-psu'
};

const sizes = {
  cabinet: 5.2,
  motherboard: 2.7,
  cpu: 0.85,
  ram: 1.35,
  gpu: 2.7,
  cooler: 1.55,
  psu: 1.65
};

let scene, camera, renderer, controls;
let initialized = false;
let cabinetRoot = null;
let motherboardRoot = null;
let assemblyRunning = false;
let assemblyStart = 0;
let previewsLoading = false;

let explodedMode = false;
let explodeProgress = 0;
let explodedButton = null;

const loaded = {};
const parts = {};
const previewRenderers = [];

const motherboardPosition = new THREE.Vector3(0, 0.10, -1.95);

let statusElement = null;

// ============================================
// STATUS
// ============================================

function createStatus() {
  if (!view || statusElement) return;

  const panel = document.createElement('div');

  panel.style.cssText = `
    position:absolute;
    top:12px;
    left:12px;
    z-index:20;
    padding:10px 14px;
    max-width:75%;
    background:rgba(8,6,16,.78);
    border:1px solid rgba(192,132,252,.45);
    border-radius:8px;
    color:#e9ddff;
    font:12px/1.5 monospace;
    pointer-events:none;
    backdrop-filter:blur(10px);
  `;

  panel.innerHTML = `
    <strong style="color:#c084fc">RIGFORGE PC ASSEMBLY</strong>
    <div id="rigforge-assembly-status">Preparing models...</div>
  `;

  view.appendChild(panel);
  statusElement = panel.querySelector('#rigforge-assembly-status');
}

function setStatus(message) {
  if (statusElement) statusElement.textContent = message;
  console.log('RIGFORGE:', message);
}

// ============================================
// EXPLODED VIEW BUTTON
// ============================================

function createExplodedViewButton() {
  if (!view || explodedButton) return;

  explodedButton = document.createElement('button');
  explodedButton.type = 'button';
  explodedButton.textContent = 'EXPLODED VIEW';

  explodedButton.style.cssText = `
    position:absolute;
    top:16px;
    right:18px;
    z-index:30;
    padding:11px 19px;
    color:#e9ddff;
    background:rgba(12,8,25,.45);
    border:1px solid rgba(192,132,252,.7);
    border-radius:30px;
    cursor:pointer;
    font:600 12px monospace;
    letter-spacing:1px;
    backdrop-filter:blur(10px);
    transition:all .2s ease;
  `;

  explodedButton.addEventListener('mouseenter', () => {
    explodedButton.style.borderColor = '#22d3ee';
    explodedButton.style.color = '#22d3ee';
  });

  explodedButton.addEventListener('mouseleave', () => {
    explodedButton.style.borderColor = 'rgba(192,132,252,.7)';
    explodedButton.style.color = '#e9ddff';
  });

  explodedButton.addEventListener('click', () => {
    if (!parts.motherboard) return;

    explodedMode = !explodedMode;

    if (explodedMode) {
      assemblyRunning = false;
      explodeProgress = 0;

      animationSteps.forEach(step => {
        const object = parts[step.name];
        if (!object) return;

        object.visible = true;
        object.position.copy(getTarget(step.name));
      });

      explodedButton.textContent = 'EXPLODED VIEW: ON';

      setStatus('Scroll down to separate parts. Scroll up to assemble.');

    } else {
      explodeProgress = 0;
      applyExplodedView();

      explodedButton.textContent = 'EXPLODED VIEW';

      setStatus('PC components returned to assembled position.');
    }
  });

  view.appendChild(explodedButton);
}

// ============================================
// LOAD MODELS
// ============================================

function loadModel(name) {
  if (loaded[name]) return Promise.resolve(loaded[name]);

  return new Promise((resolve, reject) => {
    loader.load(
      `/hardware/${name}.glb`,
      gltf => {
        loaded[name] = gltf.scene;
        resolve(gltf.scene);
      },
      undefined,
      reject
    );
  });
}

// ============================================
// NORMALIZE MODELS
// ============================================

function prepareModel(source, maxSize) {
  const model = source.clone(true);

  model.traverse(child => {
    if (!child.isMesh) return;

    child.castShadow = true;
    child.receiveShadow = true;

    if (child.material) {
      child.material = Array.isArray(child.material)
        ? child.material.map(m => m.clone())
        : child.material.clone();

      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];

      materials.forEach(m => {
        m.side = THREE.DoubleSide;
      });
    }
  });

  const wrapper = new THREE.Group();
  wrapper.add(model);
  wrapper.updateMatrixWorld(true);

  const bounds = new THREE.Box3().setFromObject(wrapper);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());

  const largest = Math.max(size.x, size.y, size.z);

  if (!largest || !Number.isFinite(largest)) return wrapper;

  const scale = maxSize / largest;

  model.scale.setScalar(scale);
  model.position.set(
    -center.x * scale,
    -center.y * scale,
    -center.z * scale
  );

  wrapper.updateMatrixWorld(true);
  return wrapper;
}

// ============================================
// SCENE
// ============================================

function createScene() {
  if (!view || renderer) return;

  createStatus();

  scene = new THREE.Scene();

  camera = new THREE.PerspectiveCamera(
    38,
    view.clientWidth / Math.max(view.clientHeight, 1),
    0.1,
    100
  );

  camera.position.set(-7, 4.5, 8);

  renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true
  });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(view.clientWidth, view.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;

  view.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.target.set(0, 0, 0);
  controls.minDistance = 4;
  controls.maxDistance = 16;

  scene.add(new THREE.HemisphereLight(0xffffff, 0x302044, 2.2));

  const key = new THREE.DirectionalLight(0xffffff, 3);
  key.position.set(-5, 8, 7);
  scene.add(key);

  const purple = new THREE.PointLight(0xa855f7, 95, 18);
  purple.position.set(-4, 3, 2);
  scene.add(purple);

  const cyan = new THREE.PointLight(0x22d3ee, 70, 18);
  cyan.position.set(4, 2, -3);
  scene.add(cyan);

  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(3.1, 64),
    new THREE.MeshBasicMaterial({
      color: 0x7c3aed,
      transparent: true,
      opacity: 0.09,
      side: THREE.DoubleSide
    })
  );

  glow.rotation.x = -Math.PI / 2;
  glow.position.y = -2.65;
  scene.add(glow);

  createExplodedViewButton();

  animate();
  loadCabinet();
}

// ============================================
// CABINET
// ============================================

async function loadCabinet() {
  try {
    setStatus('Loading empty gaming cabinet...');

    const source = await loadModel('cabinet');
    if (!renderer) return;

    cabinetRoot = prepareModel(source, sizes.cabinet);
    scene.add(cabinetRoot);

    await loadAllParts();

    setStatus('All models loaded. Ready to assemble.');
    startAssembly();

  } catch (error) {
    console.error('RIGFORGE cabinet/model loading error:', error);
    setStatus('Model loading failed. Check the browser console.');
  }
}

// ============================================
// LOAD ALL COMPONENTS
// ============================================

async function loadAllParts() {
  if (previewsLoading) return;
  previewsLoading = true;

  for (const name of names) {
    try {
      const source = await loadModel(name);

      if (!renderer) break;

      const model = prepareModel(source, sizes[name]);

      createPreview(name, source);

      if (name === 'motherboard') {
        motherboardRoot = model;
        motherboardRoot.position.copy(motherboardPosition);
        scene.add(motherboardRoot);
        parts.motherboard = motherboardRoot;
      } else {
        parts[name] = model;
        scene.add(model);
      }

    } catch (error) {
      console.error(`RIGFORGE: ${name} loading failed`, error);
    }
  }

  previewsLoading = false;
}

// ============================================
// COMPONENT POSITIONS
// ============================================

function configureParts() {
  if (!parts.motherboard) return;

  parts.motherboard.position.copy(motherboardPosition);

  if (parts.cpu) {
    parts.cpu.rotation.set(Math.PI / 2, 0, 0);
    parts.cpu.position.set(
      motherboardPosition.x + 0.108,
      motherboardPosition.y + 0.659,
      motherboardPosition.z - 0.18
    );
  }

  if (parts.ram) {
    parts.ram.rotation.set(0, 0, Math.PI / 2);
    parts.ram.position.set(
      motherboardPosition.x + 0.72,
      motherboardPosition.y + 0.66,
      motherboardPosition.z - 0.03
    );
  }

  if (parts.gpu) {
    parts.gpu.rotation.set(0, 0, 0);
    parts.gpu.position.set(
      motherboardPosition.x,
      motherboardPosition.y - 0.95,
      motherboardPosition.z + 1.35
    );
  }

  if (parts.cooler) {
    parts.cooler.rotation.set(Math.PI / 2, 0, 0);
    parts.cooler.position.set(-0.55, 0.15, 1.55);
  }

  // PSU: slightly further inside the bottom compartment.
  if (parts.psu) {
    parts.psu.rotation.set(0, 0, 0);
    parts.psu.position.set(0.05, -1.65, -1.85);
  }
}

// ============================================
// ANIMATION HELPERS
// ============================================

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function lerpPosition(object, from, to, progress) {
  const e = smooth(progress);

  object.position.set(
    THREE.MathUtils.lerp(from.x, to.x, e),
    THREE.MathUtils.lerp(from.y, to.y, e),
    THREE.MathUtils.lerp(from.z, to.z, e)
  );
}

// Faster assembly sequence.
const animationSteps = [
  {
    name: 'motherboard',
    label: 'Installing motherboard...',
    start: new THREE.Vector3(-2.2, 0.10, -1.95),
    duration: 0.8
  },
  {
    name: 'cpu',
    label: 'Fitting CPU into socket...',
    start: new THREE.Vector3(-1.2, 2.4, -0.5),
    duration: 0.45
  },
  {
    name: 'ram',
    label: 'Installing RAM memory...',
    start: new THREE.Vector3(1.8, 2.2, -0.5),
    duration: 0.45
  },
  {
    name: 'cooler',
    label: 'Installing cooling system...',
    start: new THREE.Vector3(-2.8, 1.2, 1.4),
    duration: 0.65
  },
  {
    name: 'gpu',
    label: 'Installing graphics card...',
    start: new THREE.Vector3(0, 2.5, 1.2),
    duration: 0.65
  },
  {
    name: 'psu',
    label: 'Installing power supply...',
    start: new THREE.Vector3(2.5, -1.7, -1.5),
    duration: 0.45
  }
];

// ============================================
// COMPONENT TARGET POSITIONS
// ============================================

function getTarget(name) {
  if (name === 'motherboard') return motherboardPosition.clone();

  if (name === 'cpu') {
    return new THREE.Vector3(
      motherboardPosition.x + 0.108,
      motherboardPosition.y + 0.659,
      motherboardPosition.z - 0.18
    );
  }

  if (name === 'ram') {
    return new THREE.Vector3(
      motherboardPosition.x + 0.72,
      motherboardPosition.y + 0.66,
      motherboardPosition.z - 0.03
    );
  }

  if (name === 'cooler') {
    return new THREE.Vector3(-0.55, 0.15, 1.55);
  }

  if (name === 'gpu') {
    return new THREE.Vector3(
      motherboardPosition.x,
      motherboardPosition.y - 0.95,
      motherboardPosition.z + 1.35
    );
  }

  return new THREE.Vector3(0.05, -1.65, -1.85);
}

// ============================================
// EXPLODED VIEW MOVEMENT
// ============================================

const explodedOffsets = {
  motherboard: new THREE.Vector3(-1.5, 0, 0),
  cpu: new THREE.Vector3(0, 1.25, 0),
  ram: new THREE.Vector3(1.2, 1.1, 0),
  cooler: new THREE.Vector3(-1.1, 0.8, 1.5),
  gpu: new THREE.Vector3(0, -0.9, 1.8),
  psu: new THREE.Vector3(1.3, -0.8, -1.1)
};

function applyExplodedView() {
  animationSteps.forEach(step => {
    const object = parts[step.name];
    if (!object) return;

    const target = getTarget(step.name);
    const offset = explodedOffsets[step.name];

    object.visible = true;

    object.position.copy(
      target.clone().addScaledVector(offset, explodeProgress)
    );
  });
}

function handleExplodedScroll(event) {
  if (!explodedMode) return;

  event.preventDefault();

  explodeProgress = THREE.MathUtils.clamp(
    explodeProgress + event.deltaY * 0.0015,
    0,
    1
  );

  applyExplodedView();

  if (explodeProgress >= 0.98) {
    setStatus('Exploded view: all components separated.');
  } else if (explodeProgress <= 0.02) {
    setStatus('All components assembled.');
  } else {
    setStatus(`Exploded view: ${Math.round(explodeProgress * 100)}%`);
  }
}

// ============================================
// ASSEMBLY
// ============================================

function startAssembly() {
  if (!cabinetRoot || !parts.motherboard) {
    setStatus('Waiting for all models to load...');
    return;
  }

  explodedMode = false;
  explodeProgress = 0;

  if (explodedButton) {
    explodedButton.textContent = 'EXPLODED VIEW';
  }

  configureParts();

  animationSteps.forEach(step => {
    const object = parts[step.name];
    if (!object) return;

    object.visible = true;
    object.position.copy(step.start);
  });

  assemblyStart = performance.now();
  assemblyRunning = true;

  setStatus('Starting full PC assembly...');
}

function updateAssembly(now) {
  if (!assemblyRunning) return;

  const elapsed = (now - assemblyStart) / 1000;
  let allComplete = true;
  let timeline = 0;

  for (const step of animationSteps) {
    const object = parts[step.name];

    if (!object) {
      timeline += step.duration;
      continue;
    }

    const local = elapsed - timeline;

    if (local < 0) {
      object.visible = false;
      allComplete = false;
    } else {
      object.visible = true;

      const progress = Math.min(local / step.duration, 1);

      lerpPosition(
        object,
        step.start,
        getTarget(step.name),
        progress
      );

      if (progress < 1) {
        allComplete = false;
        setStatus(step.label);
      }
    }

    timeline += step.duration;
  }

  if (allComplete) {
    assemblyRunning = false;

    animationSteps.forEach(step => {
      const object = parts[step.name];

      if (object) {
        object.position.copy(getTarget(step.name));
        object.visible = true;
      }
    });

    setStatus('PC assembly preview complete. Inspect the component fit!');
    console.log('RIGFORGE: FULL ASSEMBLY ANIMATION COMPLETE.');
  }
}

// ============================================
// COMPONENT PREVIEWS
// ============================================

function createPreview(name, source) {
  const container = document.querySelector(previewIds[name]);

  if (!container || container.dataset.ready === 'true') return;

  container.dataset.ready = 'true';

  const previewScene = new THREE.Scene();

  const previewCamera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
  previewCamera.position.set(3, 2.1, 3.5);
  previewCamera.lookAt(0, 0, 0);

  const previewRenderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true
  });

  previewRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

  const width = container.clientWidth || 100;
  const height = container.clientHeight || 90;

  previewRenderer.setSize(width, height);
  previewRenderer.outputColorSpace = THREE.SRGBColorSpace;
  previewRenderer.toneMapping = THREE.ACESFilmicToneMapping;

  container.appendChild(previewRenderer.domElement);

  previewScene.add(new THREE.HemisphereLight(0xffffff, 0x302044, 2));

  const light = new THREE.DirectionalLight(0xffffff, 3);
  light.position.set(4, 5, 5);
  previewScene.add(light);

  previewScene.add(prepareModel(source, 1.5));

  previewRenderers.push({
    container,
    renderer: previewRenderer,
    camera: previewCamera,
    scene: previewScene
  });

  previewRenderer.render(previewScene, previewCamera);
}

// ============================================
// COMPATIBILITY CHECK
// ============================================

function runCompatibilityCheck() {
  const cpu = document.querySelector('#hc-cpu')?.value;
  const motherboard = document.querySelector('#hc-motherboard')?.value;
  const gpu = document.querySelector('#hc-gpu')?.value;
  const ram = document.querySelector('#hc-ram')?.value;
  const psu = document.querySelector('#hc-psu')?.value;

  const results = document.querySelector('#hc-results');
  if (!results) return;

  const boardSocket = { b650: 'AM5', a620: 'AM5', b760: 'LGA1700' };
  const cpuSocket = { ryzen7800: 'AM5', ryzen7600: 'AM5', i514600k: 'LGA1700' };

  const issues = [];
  const warnings = [];

  // Socket match
  if (boardSocket[motherboard] !== cpuSocket[cpu]) {
    issues.push(
      `Socket mismatch: the selected motherboard uses ${boardSocket[motherboard]} but the CPU uses ${cpuSocket[cpu]}.`
    );
  }

  // Memory type
  if (boardSocket[motherboard] === 'AM5' && ram === 'ddr4') {
    issues.push('AM5 motherboards only support DDR5 memory. DDR4 will not fit.');
  } else if (motherboard === 'b760' && ram === 'ddr5') {
    warnings.push('B760 boards come in DDR4 or DDR5 versions. Confirm the exact board model.');
  } else if (motherboard === 'b760' && ram === 'ddr4') {
    warnings.push('Verify that your B760 board is the DDR4 version.');
  }

  // Board / CPU tier
  if (motherboard === 'a620' && cpu === 'ryzen7800') {
    warnings.push('A620 boards have no CPU overclocking and modest VRMs. Fine for the 7800X3D, but B650 is a safer pairing.');
  }

  // Power
  if (gpu === 'rtx4070' && psu === '550w') {
    warnings.push('550W PSU may be insufficient for an RTX 4070 SUPER. Consider a quality 750W PSU.');
  }
  if (cpu === 'i514600k' && gpu === 'rtx4070' && psu === '550w') {
    warnings.push('The i5-14600K draws a lot under load; 550W leaves very little headroom.');
  }

  if (issues.length) {
    results.innerHTML = `
      <span style="color:#ff7777">COMPATIBILITY ISSUES FOUND</span>
      ${issues.map(item => `<p>✕ ${item}</p>`).join('')}
      ${warnings.map(item => `<p>⚠ ${item}</p>`).join('')}
    `;
  } else if (warnings.length) {
    results.innerHTML = `
      <span style="color:#ffd27a">CHECK WARNINGS</span>
      ${warnings.map(item => `<p>⚠ ${item}</p>`).join('')}
    `;
  } else {
    results.innerHTML = `
      <span style="color:#8dffbd">CONFIGURATION CHECK PASSED</span>
      <p>Your selected configuration passed the basic compatibility rules.</p>
      <p>Verify exact motherboard, cooler, case and PSU specifications before purchasing.</p>
    `;
  }
}

// ============================================
// RESIZE
// ============================================

function resizeScene() {
  if (!renderer || !camera || !view) return;

  const width = view.clientWidth;
  const height = view.clientHeight;

  if (!width || !height) return;

  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);

  previewRenderers.forEach(preview => {
    const w = preview.container.clientWidth;
    const h = preview.container.clientHeight;

    if (!w || !h) return;

    preview.camera.aspect = w / h;
    preview.camera.updateProjectionMatrix();
    preview.renderer.setSize(w, h);
    preview.renderer.render(preview.scene, preview.camera);
  });
}

// ============================================
// MAIN RENDER LOOP
// ============================================

function animate(now = 0) {
  requestAnimationFrame(animate);

  if (!renderer || !scene || !camera) return;
  if (page?.hidden) return;

  updateAssembly(now);
  controls?.update();

  renderer.render(scene, camera);
}

// ============================================
// OPEN / CLOSE
// ============================================

function openChecker() {
  if (!page) return;

  page.hidden = false;
  document.body.classList.add('hardware-checker-active');

  requestAnimationFrame(() => {
    if (!initialized) {
      createScene();
      initialized = true;
    } else {
      resizeScene();
    }
  });
}

function closeChecker() {
  if (!page) return;

  page.hidden = true;
  document.body.classList.remove('hardware-checker-active');
}

// ============================================
// BUTTONS AND SCROLL
// ============================================

if (openButton && page && backButton && view) {
  openButton.addEventListener('click', openChecker);
  backButton.addEventListener('click', closeChecker);

  document.querySelector('#hc-assemble')
    ?.addEventListener('click', startAssembly);

  document.querySelector('#hc-replay')
    ?.addEventListener('click', startAssembly);

  document.querySelector('#hc-check')
    ?.addEventListener('click', runCompatibilityCheck);

  // Scroll down to explode, scroll up to reassemble.
  view.addEventListener('wheel', handleExplodedScroll, {
    passive: false
  });

  window.addEventListener('resize', resizeScene);

} else {
  console.error('RIGFORGE: Required checker HTML elements are missing.');
}
