
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// ============================================
// RIGFORGE — AI HARDWARE CHECKER
// Stage 1: Load and inspect all 7 GLB models
// ============================================

const page = document.querySelector('#hardware-checker-page');
const openButton = document.querySelector('#open-compatibility-checker');
const backButton = document.querySelector('#hc-back');
const view = document.querySelector('#hardware-3d-view');

if (!page || !openButton || !backButton || !view) {
  console.error('RIGFORGE: Checker HTML elements are missing.');
} else {
  let scene;
  let camera;
  let renderer;
  let controls;
  let animationId;
  let initialized = false;

  const loader = new GLTFLoader();
  const modelGroup = new THREE.Group();
  const modelNames = [
    'motherboard',
    'cpu',
    'ram',
    'gpu',
    'psu',
    'cooler',
    'cabinet'
  ];

  const modelPositions = {
    motherboard: [-2.8, 0, 0],
    cpu: [0, 0, 0],
    ram: [2.8, 0, 0],
    gpu: [0, 0, 2.8],
    psu: [-2.8, 0, 2.8],
    cooler: [2.8, 0, 2.8],
    cabinet: [0, 0, -3]
  };

  function createScene() {
    scene = new THREE.Scene();
    scene.background = null;

    camera = new THREE.PerspectiveCamera(
      40,
      view.clientWidth / view.clientHeight,
      0.1,
      100
    );

    camera.position.set(9, 7, 11);

    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true
    });

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(view.clientWidth, view.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    view.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3;
    controls.maxDistance = 22;

    scene.add(new THREE.HemisphereLight(0xffffff, 0x34204f, 2));

    const keyLight = new THREE.DirectionalLight(0xffffff, 3);
    keyLight.position.set(6, 10, 8);
    scene.add(keyLight);

    const purpleLight = new THREE.PointLight(0xa855f7, 90, 20);
    purpleLight.position.set(-5, 3, 2);
    scene.add(purpleLight);

    const cyanLight = new THREE.PointLight(0x22d3ee, 65, 20);
    cyanLight.position.set(5, 2, -4);
    scene.add(cyanLight);

    const floor = new THREE.GridHelper(20, 30, 0x8b5cf6, 0x33264c);
    floor.position.y = -2;
    scene.add(floor);

    scene.add(modelGroup);

    loadModels();
    animate();
  }

  function loadModels() {
    modelNames.forEach((name) => {
      const path = `/hardware/${name}.glb`;

      loader.load(
        path,
        (gltf) => {
          const model = gltf.scene;

          model.traverse((child) => {
            if (child.isMesh) {
              child.castShadow = true;
              child.receiveShadow = true;
              if (child.material) {
                child.material.side = THREE.DoubleSide;
              }
            }
          });

          // Normalize model size for inspection.
          const box = new THREE.Box3().setFromObject(model);
          const size = box.getSize(new THREE.Vector3());
          const maxDimension = Math.max(size.x, size.y, size.z);

          if (maxDimension > 0) {
            const scale = 2.2 / maxDimension;
            model.scale.setScalar(scale);
          }

          model.position.set(...modelPositions[name]);
          model.userData.modelName = name;
          modelGroup.add(model);

          console.log(`RIGFORGE: ${name}.glb loaded`);
        },
        undefined,
        (error) => {
          console.error(`RIGFORGE: Failed to load ${name}.glb`, error);
        }
      );
    });
  }

  function animate() {
    animationId = requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
  }

  function resize() {
    if (!renderer || !camera) return;

    const width = view.clientWidth;
    const height = view.clientHeight;

    if (!width || !height) return;

    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  }

  function openChecker() {
    page.hidden = false;
    document.body.classList.add('hardware-checker-active');

    if (!initialized) {
      initialized = true;
      requestAnimationFrame(() => {
        createScene();
        resize();
      });
    } else {
      resize();
    }
  }

  function closeChecker() {
    page.hidden = true;
    document.body.classList.remove('hardware-checker-active');
  }

  openButton.addEventListener('click', openChecker);
  backButton.addEventListener('click', closeChecker);
  window.addEventListener('resize', resize);
}
