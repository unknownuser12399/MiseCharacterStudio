import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { BuiltCharacter, RigBone } from '../core/types';

export type CameraPresetId = 'full' | 'face' | 'bust' | 'side' | 'back';
export type LightingMode = 'warm' | 'neutral' | 'dusk';

export class StudioViewport {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private characterGroup: THREE.Group;
  private skeletonGroup: THREE.Group;
  private floorMesh: THREE.Mesh;

  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;

  private turntable = false;
  private wireframe = false;
  private showSkeleton = false;
  private lightingMode: LightingMode = 'warm';

  private activeCameraPreset: CameraPresetId = 'full';
  private targetCamPos = new THREE.Vector3(0, 1.05, 2.75);
  private targetLookAt = new THREE.Vector3(0, 0.92, 0);
  private animatingCamera = false;

  private characterHeight = 1.65;
  private headCenterY = 1.55;
  private rafId = 0;
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.05, 40);
    this.camera.position.copy(this.targetCamPos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.35;
    this.controls.maxDistance = 6.0;
    this.controls.maxPolarAngle = Math.PI * 0.92;
    this.controls.target.copy(this.targetLookAt);
    this.controls.addEventListener('start', () => {
      this.animatingCamera = false;
    });

    // Anime-friendly soft studio lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xfff9f2, 0xd8cfc4, 1.25);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff6eb, 1.35);
    this.keyLight.position.set(1.8, 2.8, 2.6);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 9;
    const d = 1.6;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d * 1.4;
    this.keyLight.shadow.camera.bottom = -d * 0.5;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xe4eeff, 0.55);
    this.fillLight.position.set(-2.2, 1.5, 1.4);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(0xfff2e0, 0.65);
    this.rimLight.position.set(-0.6, 2.2, -2.5);
    this.scene.add(this.rimLight);

    // Subtle studio floor shadow disc (no cluttered grid lines)
    const floorGeo = new THREE.CircleGeometry(1.15, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xe6e0d5,
      roughness: 0.96,
      metalness: 0,
      transparent: true,
      opacity: 0.72,
    });
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.receiveShadow = true;
    this.floorMesh.position.y = -0.001;
    this.scene.add(this.floorMesh);

    this.characterGroup = new THREE.Group();
    this.scene.add(this.characterGroup);

    this.skeletonGroup = new THREE.Group();
    this.skeletonGroup.visible = false;
    this.scene.add(this.skeletonGroup);

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);

    this.animate();
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  public setCharacter(built: BuiltCharacter): void {
    this.disposeGroup(this.characterGroup);
    this.disposeGroup(this.skeletonGroup);

    // Measure height & head Y for smart camera framing across petite/tall/chibi builds
    let minY = Infinity;
    let maxY = -Infinity;
    for (const part of built.parts) {
      for (let i = 1; i < part.positions.length; i += 3) {
        const y = part.positions[i];
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    const yShift = Number.isFinite(minY) ? -minY : 0;
    this.characterHeight = Number.isFinite(maxY - minY) ? Math.max(0.8, maxY - minY) : 1.65;
    const headBone = built.bones.find((b) => b.name === 'Head');
    this.headCenterY = headBone ? headBone.position[1] + yShift + 0.08 : this.characterHeight * 0.9;

    // Shared toon-friendly soft matte material per part category
    let cachedIrisTex: THREE.DataTexture | null = null;

    for (const part of built.parts) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(part.normals, 3));
      // Convert sRGB 0..1 vertex colors to Three.js linear working space
      const linCol = new Float32Array(part.colors.length);
      for (let i = 0; i < part.colors.length; i++) {
        const c = part.colors[i];
        linCol[i] = c <= 0.04045 ? c / 12.92 : Math.pow((Math.min(1, Math.max(0, c)) + 0.055) / 1.055, 2.4);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(linCol, 3));
      if (part.uvs) {
        geo.setAttribute('uv', new THREE.BufferAttribute(part.uvs, 2));
      }
      geo.setIndex(new THREE.BufferAttribute(part.indices, 1));

      let mat: THREE.Material;
      if (part.materialSlot === 'iris' && part.irisTextureRgb && part.uvs) {
        if (!cachedIrisTex) {
          const rgba = new Uint8Array(256 * 256 * 4);
          for (let i = 0; i < 256 * 256; i++) {
            rgba[i * 4] = part.irisTextureRgb[i * 3];
            rgba[i * 4 + 1] = part.irisTextureRgb[i * 3 + 1];
            rgba[i * 4 + 2] = part.irisTextureRgb[i * 3 + 2];
            rgba[i * 4 + 3] = 255;
          }
          cachedIrisTex = new THREE.DataTexture(rgba, 256, 256, THREE.RGBAFormat);
          cachedIrisTex.colorSpace = THREE.SRGBColorSpace;
          cachedIrisTex.flipY = true;
          cachedIrisTex.needsUpdate = true;
        }
        mat = new THREE.MeshStandardMaterial({
          map: cachedIrisTex,
          roughness: 0.45,
          metalness: 0.0,
          side: THREE.DoubleSide,
          wireframe: this.wireframe,
        });
      } else {
        const roughness =
          part.category === 'hair' ? 0.62 : part.category === 'eyes' ? 0.35 : 0.86;
        mat = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness,
          metalness: 0.0,
          side: THREE.DoubleSide,
          wireframe: this.wireframe,
        });
      }

      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = part.name;
      mesh.position.y = yShift;
      mesh.castShadow = part.category !== 'eyes';
      mesh.receiveShadow = false;
      this.characterGroup.add(mesh);
    }

    this.buildSkeletonOverlay(built.bones, yShift);
    this.skeletonGroup.visible = this.showSkeleton;
  }

  private buildSkeletonOverlay(bones: RigBone[], yShift: number): void {
    const lineVerts: number[] = [];
    const jointGeo = new THREE.SphereGeometry(0.011, 8, 8);
    const jointMat = new THREE.MeshBasicMaterial({ color: 0xcc4a2f, depthTest: false });

    for (let i = 0; i < bones.length; i++) {
      const b = bones[i];
      const dot = new THREE.Mesh(jointGeo, jointMat);
      dot.position.set(b.position[0], b.position[1] + yShift, b.position[2]);
      dot.renderOrder = 999;
      this.skeletonGroup.add(dot);

      if (b.parent >= 0) {
        const p = bones[b.parent];
        lineVerts.push(
          p.position[0],
          p.position[1] + yShift,
          p.position[2],
          b.position[0],
          b.position[1] + yShift,
          b.position[2],
        );
      }
    }

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineVerts, 3));
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x1d1b18,
      depthTest: false,
      transparent: true,
      opacity: 0.78,
    });
    const lines = new THREE.LineSegments(lineGeo, lineMat);
    lines.renderOrder = 998;
    this.skeletonGroup.add(lines);
  }

  public setCameraPreset(preset: CameraPresetId): void {
    this.activeCameraPreset = preset;
    const h = this.characterHeight;
    const headY = this.headCenterY;

    switch (preset) {
      case 'face':
        this.targetLookAt.set(0, headY, 0.02);
        this.targetCamPos.set(0, headY + 0.02, Math.max(0.56, h * 0.38));
        break;
      case 'bust':
        this.targetLookAt.set(0, headY - h * 0.14, 0);
        this.targetCamPos.set(0.2, headY - h * 0.08, Math.max(1.08, h * 0.74));
        break;
      case 'side':
        this.targetLookAt.set(0, h * 0.49, 0);
        this.targetCamPos.set(Math.max(2.65, h * 1.92), h * 0.54, 0.15);
        break;
      case 'back':
        this.targetLookAt.set(0, h * 0.49, 0);
        this.targetCamPos.set(0, h * 0.55, -Math.max(2.65, h * 1.92));
        break;
      case 'full':
      default:
        this.targetLookAt.set(0, h * 0.49, 0);
        this.targetCamPos.set(0.22, h * 0.54, Math.max(2.8, h * 1.98));
        break;
    }
    this.animatingCamera = true;
  }

  public getCameraPreset(): CameraPresetId {
    return this.activeCameraPreset;
  }

  public setTurntable(enabled: boolean): void {
    this.turntable = enabled;
  }

  public setWireframe(enabled: boolean): void {
    this.wireframe = enabled;
    this.characterGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && 'wireframe' in obj.material) {
        (obj.material as THREE.MeshStandardMaterial).wireframe = enabled;
      }
    });
  }

  public setShowSkeleton(enabled: boolean): void {
    this.showSkeleton = enabled;
    this.skeletonGroup.visible = enabled;
  }

  public cycleLighting(): LightingMode {
    const order: LightingMode[] = ['warm', 'neutral', 'dusk'];
    const next = order[(order.indexOf(this.lightingMode) + 1) % order.length];
    this.lightingMode = next;
    const pane = this.container.parentElement;

    if (next === 'warm') {
      this.hemiLight.color.setHex(0xfff9f2);
      this.hemiLight.groundColor.setHex(0xd8cfc4);
      this.hemiLight.intensity = 1.25;
      this.keyLight.color.setHex(0xfff6eb);
      this.keyLight.intensity = 1.35;
      this.rimLight.color.setHex(0xfff2e0);
      this.rimLight.intensity = 0.65;
      if (pane) pane.style.background = 'radial-gradient(circle at 50% 35%, #f7f4ee 0%, #e4dfd4 100%)';
    } else if (next === 'neutral') {
      this.hemiLight.color.setHex(0xffffff);
      this.hemiLight.groundColor.setHex(0xd6d8dc);
      this.hemiLight.intensity = 1.3;
      this.keyLight.color.setHex(0xffffff);
      this.keyLight.intensity = 1.25;
      this.rimLight.color.setHex(0xe8f2ff);
      this.rimLight.intensity = 0.55;
      if (pane) pane.style.background = 'radial-gradient(circle at 50% 35%, #f2f3f5 0%, #dcdfe4 100%)';
    } else {
      this.hemiLight.color.setHex(0xc8d8f0);
      this.hemiLight.groundColor.setHex(0x494452);
      this.hemiLight.intensity = 0.95;
      this.keyLight.color.setHex(0xffc99e);
      this.keyLight.intensity = 1.55;
      this.rimLight.color.setHex(0x9ec5ff);
      this.rimLight.intensity = 1.1;
      if (pane) pane.style.background = 'radial-gradient(circle at 50% 35%, #3a3942 0%, #24232a 100%)';
    }
    return next;
  }

  private disposeGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
        child.geometry.dispose();
        const mat = child.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    }
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);

    if (this.animatingCamera) {
      this.camera.position.lerp(this.targetCamPos, 0.14);
      this.controls.target.lerp(this.targetLookAt, 0.14);
      if (
        this.camera.position.distanceTo(this.targetCamPos) < 0.004 &&
        this.controls.target.distanceTo(this.targetLookAt) < 0.004
      ) {
        this.animatingCamera = false;
      }
    }

    if (this.turntable) {
      this.characterGroup.rotation.y += 0.008;
      this.skeletonGroup.rotation.y = this.characterGroup.rotation.y;
    } else if (Math.abs(this.characterGroup.rotation.y) > 0.001) {
      this.characterGroup.rotation.y *= 0.88;
      this.skeletonGroup.rotation.y = this.characterGroup.rotation.y;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.disposeGroup(this.characterGroup);
    this.disposeGroup(this.skeletonGroup);
    this.renderer.dispose();
  }
}
