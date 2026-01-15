import React, { useRef, useMem, useEffect, useMemo, forwardRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  VIRTUAL_DEVICE_ID,
  UPLOADED_IMAGE_ID,
} from "../hooks/useCamera"; 

const fragmentShader = `
  varying vec2 vUv;
  uniform sampler2D uTexture;
  uniform float uBrightness;
  uniform float uContrast;
  uniform float uSaturation;
  uniform float uHue;
  uniform float uSharpness;
  uniform float uTemperature;
  uniform float uTint;
  uniform float uVibrance;
  uniform vec2 uTextureSize;
  uniform bool uNeedsFiltering;

  vec3 adjustSaturation(vec3 color, float saturation) {
      float grey = dot(color, vec3(0.299, 0.587, 0.114));
      return mix(vec3(grey), color, saturation);
  }
  vec3 adjustHue(vec3 color, float hue) {
      float angle = hue * 3.14159265 / 180.0;
      float s = sin(angle);
      float c = cos(angle);
      mat3 m = mat3(
          vec3(0.299 + 0.701*c - 0.299*s, 0.587 - 0.587*c - 0.587*s, 0.114 - 0.114*c + 0.886*s),
          vec3(0.299 - 0.299*c + 0.143*s, 0.587 + 0.413*c + 0.140*s, 0.114 - 0.114*c - 0.283*s),
          vec3(0.299 - 0.299*c - 0.701*s, 0.587 - 0.587*c + 0.587*s, 0.114 + 0.886*c + 0.114*s)
      );
      return clamp(m * color, 0.0, 1.0);
  }
  vec3 adjustSharpness(vec3 color, float sharpness) {
      if (sharpness == 0.0) return color;
      vec2 texelSize = 1.0 / uTextureSize;
      vec3 c_c = texture2D(uTexture, vUv).rgb;
      vec3 c_l = texture2D(uTexture, vUv - vec2(texelSize.x, 0.0)).rgb;
      vec3 c_r = texture2D(uTexture, vUv + vec2(texelSize.x, 0.0)).rgb;
      vec3 c_t = texture2D(uTexture, vUv + vec2(0.0, texelSize.y)).rgb;
      vec3 c_b = texture2D(uTexture, vUv - vec2(0.0, texelSize.y)).rgb;
      vec3 sharpened = (c_c * 5.0) - (c_t + c_b + c_l + c_r);
      return clamp(mix(c_c, sharpened, sharpness), 0.0, 1.0);
  }
  vec3 adjustTemperature(vec3 color, float temp) {
      color.r += temp * 0.5;
      color.b -= temp * 0.5;
      return clamp(color, 0.0, 1.0);
  }
  vec3 adjustTint(vec3 color, float tint) {
      color.g += tint * 0.5;
      return clamp(color, 0.0, 1.0);
  }
  vec3 adjustVibrance(vec3 color, float vibrance) {
      if (vibrance == 0.0) return color;
      float sat = max(color.r, max(color.g, color.b)) - min(color.r, min(color.g, color.b));
      float grey = dot(color, vec3(0.299, 0.587, 0.114));
      return clamp(mix(vec3(grey), color, 1.0 + (vibrance * (1.0 - sat))), 0.0, 1.0);
  }

  void main() {
      vec3 color = texture2D(uTexture, vUv).rgb;
      if (uNeedsFiltering) {
          vec3 sharpenedColor = adjustSharpness(color, uSharpness);
          color = adjustSaturation(sharpenedColor, uSaturation);
          color = adjustHue(color, uHue);
          color = adjustTemperature(color, uTemperature);
          color = adjustTint(color, uTint);
          color = adjustVibrance(color, uVibrance);
          color *= uBrightness;
          color = ((color - 0.5) * max(uContrast, 0.0)) + 0.5;
      }
      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  }
`;

const vertexShader = `
  varying vec2 vUv;
  uniform float uRotation;
  void main() {
    // Basic rotation logic for UVs (0 or 90 degrees)
    if (uRotation > 0.5) {
      // Rotate 90 degrees CW and flip/adjust to keep centered
      vUv = vec2(uv.y, 1.0 - uv.x);
    } else {
      vUv = uv;
    }
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const Scene = ({ videoRef, hpImageRef, uploadedImageRef, selectedDeviceId, filters, lastSnapshotTime }) => {
  const meshRef = useRef();
  const shaderRef = useRef();
  
  const lastUpdateRef = useRef(0);

  const videoTextureRef = useRef(); 
  
  const hpTexture = useMemo(() => {
    const tex = new THREE.Texture();
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  }, []);

  const uploadedTexture = useMemo(() => {
    const tex = new THREE.Texture();
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  }, []);

  const uniforms = useMemo(() => ({
    uTexture: { value: null },
    uBrightness: { value: 1.0 },
    uContrast: { value: 1.0 },
    uSaturation: { value: 1.0 },
    uHue: { value: 0.0 },
    uSharpness: { value: 0.0 },
    uTemperature: { value: 0.0 },
    uTint: { value: 0.0 },
    uVibrance: { value: 0.0 },
    uTextureSize: { value: new THREE.Vector2(1, 1) },
    uNeedsFiltering: { value: true },
    uRotation: { value: 0.0 },
  }), []);

  useFrame((state) => {
    const { viewport } = state; 
    if (!shaderRef.current || !meshRef.current) return;

    let activeTexture = null;
    let textureSize = [1, 1];
    let needsFiltering = true;
    let isVertical = false;

    if (selectedDeviceId === VIRTUAL_DEVICE_ID) {
      activeTexture = hpTexture;
      if (hpImageRef.current && hpImageRef.current.complete && hpImageRef.current.naturalWidth > 0) {
        if (hpTexture.image !== hpImageRef.current) {
          hpTexture.image = hpImageRef.current;
        }
        
        if (lastSnapshotTime !== lastUpdateRef.current) {
          hpTexture.needsUpdate = true;
          lastUpdateRef.current = lastSnapshotTime;
        }

        textureSize = [hpImageRef.current.naturalWidth, hpImageRef.current.naturalHeight];
        // Detect if portrait
        if (textureSize[1] > textureSize[0]) isVertical = true;
      }
      needsFiltering = true;
    
    } else if (selectedDeviceId === UPLOADED_IMAGE_ID) {
      activeTexture = uploadedTexture;
      if (uploadedImageRef.current && uploadedImageRef.current.complete && uploadedImageRef.current.naturalWidth > 0) {
        if (uploadedTexture.image !== uploadedImageRef.current) {
          uploadedTexture.image = uploadedImageRef.current;
        }
        uploadedTexture.needsUpdate = true;
        textureSize = [uploadedImageRef.current.naturalWidth, uploadedImageRef.current.naturalHeight];
        if (textureSize[1] > textureSize[0]) isVertical = true;
      }
      needsFiltering = true;
    
    } else { 
      if (videoRef.current && videoRef.current.readyState >= 3) {
        if (!videoTextureRef.current) {
          videoTextureRef.current = new THREE.VideoTexture(videoRef.current);
        }
        activeTexture = videoTextureRef.current;
        textureSize = [videoRef.current.videoWidth, videoRef.current.videoHeight];
      }
      needsFiltering = true;
    }

    const uniforms = shaderRef.current.uniforms;
    uniforms.uTexture.value = activeTexture;
    uniforms.uTextureSize.value.set(textureSize[0], textureSize[1]);
    uniforms.uNeedsFiltering.value = needsFiltering;
    uniforms.uRotation.value = isVertical ? 1.0 : 0.0;
    
    uniforms.uBrightness.value = filters.brightness / 100.0;
    uniforms.uContrast.value = filters.contrast / 100.0;
    uniforms.uSaturation.value = filters.saturation / 100.0;
    uniforms.uHue.value = filters.hue;
    uniforms.uSharpness.value = filters.sharpness / 100.0;
    uniforms.uTemperature.value = filters.temperature / 100.0;
    uniforms.uTint.value = filters.tint / 100.0;
    uniforms.uVibrance.value = filters.vibrance / 100.0;

    // Use effectively SWAPPED roles for orientation detection if vertical
    let effectiveImgAspect = textureSize[1] === 0 ? 1 : textureSize[0] / textureSize[1];
    if (isVertical) {
        effectiveImgAspect = 1.0 / effectiveImgAspect; // Swap aspect ratio
    }

    const viewportAspect = viewport.width / viewport.height; 
    
    let scaleX, scaleY;
    
    if (effectiveImgAspect > viewportAspect) {
      scaleX = viewport.width;
      scaleY = viewport.width / effectiveImgAspect;
    } else {
      scaleY = viewport.height;
      scaleX = viewport.height * effectiveImgAspect;
    }
    
    meshRef.current.scale.set(scaleX, scaleY, 1);
  });

  return (
    <mesh ref={meshRef}>
      <planeGeometry args={[1, 1]} /> 
      <shaderMaterial
        ref={shaderRef}
        fragmentShader={fragmentShader}
        vertexShader={vertexShader}
        uniforms={uniforms}
      />
    </mesh>
  );
};

export const WebGLCanvas = (props) => {
  return (
    <Canvas gl={{ preserveDrawingBuffer: true }}>
      <Scene {...props} />
    </Canvas>
  );
};

export const WebGLCanvasFinal = forwardRef((props, ref) => {
  const { videoRef, hpImageRef, uploadedImageRef, selectedDeviceId } = props;
  
  // Calculate source dimensions
  const getDims = () => {
    if (selectedDeviceId === VIRTUAL_DEVICE_ID && hpImageRef.current) {
      return [hpImageRef.current.naturalWidth, hpImageRef.current.naturalHeight];
    }
    if (selectedDeviceId === UPLOADED_IMAGE_ID && uploadedImageRef.current) {
      return [uploadedImageRef.current.naturalWidth, uploadedImageRef.current.naturalHeight];
    }
    if (videoRef.current) {
      return [videoRef.current.videoWidth, videoRef.current.videoHeight];
    }
    return [1920, 1080]; // Fallback
  };

  const [w, h] = getDims();
  const ratio = h === 0 ? 1 : w / h;
  
  // High-res target (ensure at least one dimension is large)
  const targetH = 4000;
  const targetW = Math.round(targetH * ratio);

  return (
    <div 
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '1px',
        height: '1px',
        opacity: 0.01,
        pointerEvents: 'none',
        zIndex: -110,
        overflow: 'hidden'
      }}
    >
      <Canvas
        key={`${targetW}-${targetH}`} // Force recreation if resolution changes
        gl={{ preserveDrawingBuffer: true, antialias: true, alpha: false }}
        dpr={1}
        orthographic
        camera={{ position: [0, 0, 5] }}
        style={{ width: `${targetW}px`, height: `${targetH}px` }}
        onCreated={({ gl }) => {
          if (typeof ref === "function") ref(gl.domElement);
          else if (ref) ref.current = gl.domElement;
        }}
      >
        <Scene {...props} />
      </Canvas>
    </div>
  );
});


export default WebGLCanvas;