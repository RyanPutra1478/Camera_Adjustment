import { useState, useRef, useEffect } from "react";

const INITIAL_FILTERS = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  hue: 0,
  temperature: 0,
  tint: 0,
  vibrance: 0,
  sharpness: 0,
};

export const useFilters = () => {
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const filtersRef = useRef(filters);

  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    setFilters((prev) => ({ ...prev, [name]: parseFloat(value) }));
  };

  const resetFilters = () => {
    setFilters(INITIAL_FILTERS);
  };

  return { filters, handleFilterChange, filtersRef, resetFilters };
};
