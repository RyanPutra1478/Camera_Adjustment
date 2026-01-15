import { useState, useEffect, useRef } from "react";

export const VIRTUAL_DEVICE_ID = "hp_camera_snapshot";
export const UPLOADED_IMAGE_ID = "uploaded_image";

export const useCamera = () => {
  const videoRef = useRef(null);
  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [error, setError] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const handleDeviceChange = (e) => {
    setSelectedDeviceId(e.target.value);
  };

  useEffect(() => {
    const getDevices = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        stream.getTracks().forEach((track) => track.stop());

        const allDevices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = allDevices.filter((d) => d.kind === "videoinput");

        const hpVirtualDevice = {
          deviceId: VIRTUAL_DEVICE_ID,
          label: "HP Camera (Snapshot)",
          kind: "videoinput",
        };
        const uploadVirtualDevice = {
          deviceId: UPLOADED_IMAGE_ID,
          label: "Uploaded Image (Static)",
          kind: "videoinput",
        };

        const allAvailableDevices = [
          ...videoDevices,
          hpVirtualDevice,
          uploadVirtualDevice,
        ];
        
        setDevices(allAvailableDevices);

        if (videoDevices.length > 0) {
          setSelectedDeviceId(videoDevices[0].deviceId);
        } else {
          setSelectedDeviceId(VIRTUAL_DEVICE_ID); 
        }
      } catch (err) {
        let msg = "Gagal mengakses kamera.";
        if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
          msg = "Izin untuk mengakses kamera ditolak.";
        }
        setError(msg);
      } finally {
        setIsLoading(false); 
      }
    };
    getDevices();
  }, []); 

  useEffect(() => {
    if (!selectedDeviceId) return;

    if (videoRef.current && videoRef.current.srcObject) {
      videoRef.current.srcObject.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    
    if (
      selectedDeviceId === VIRTUAL_DEVICE_ID ||
      selectedDeviceId === UPLOADED_IMAGE_ID
    ) {
      setIsLoading(false);
      setError(null);
      return;
    }

    let currentStream;
    const setupCamera = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const constraints = {
          video: {
            deviceId: { exact: selectedDeviceId },
            width: { ideal: 4608 },
            height: { ideal: 3456 },
          },
        };
        currentStream = await navigator.mediaDevices.getUserMedia(constraints);
        if (videoRef.current) {
          videoRef.current.srcObject = currentStream;
          videoRef.current.onloadedmetadata = () => {
            videoRef.current.play();
            setIsLoading(false);
          };
        }
      } catch (err) {
        setError(`Gagal memulai kamera: ${err.message}`);
        setIsLoading(false);
      }
    };

    setupCamera();

    return () => {
      if (currentStream) {
        currentStream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [selectedDeviceId]); 

  return {
    videoRef,
    devices,
    selectedDeviceId,
    error,
    isLoading,
    handleDeviceChange,
  };
};
