import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000';

const api = axios.create({
  baseURL: `${API_BASE}/api`,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('gps_admin_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export const getUploadsBase = () => API_BASE;

export const authApi = {
  login: (email, password) => api.post('/auth/admin/login', { email, password }),
  me: () => api.get('/auth/me'),
};

export const captureApi = {
  all: () => api.get('/captures/all'),
  stegoConfig: () => api.get('/captures/stego-config'),
  decode: (id, password) => api.post(`/captures/${id}/decode`, { password }),
  decodeFile: (formData) =>
    api.post('/captures/decode-file', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
};

export default api;
