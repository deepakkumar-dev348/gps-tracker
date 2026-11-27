import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000';

const api = axios.create({
  baseURL: `${API_BASE}/api`,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('gps_user_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export const getUploadsBase = () => API_BASE;

export const authApi = {
  login: (email, password) => api.post('/auth/login', { email, password }),
  register: (name, email, password) => api.post('/auth/register', { name, email, password }),
  me: () => api.get('/auth/me'),
};

export const captureApi = {
  upload: (formData) =>
    api.post('/captures', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  mine: () => api.get('/captures/mine'),
};

export default api;
