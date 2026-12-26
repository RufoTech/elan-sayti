import axios from 'axios';

const base = import.meta.env.VITE_API_URL || 'http://localhost:4000';

const api = axios.create({ baseURL: `${base}/api` });

api.interceptors.request.use((cfg) => {
  const token = localStorage.getItem('elan_token');
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  return cfg;
});

export default api;

export function getUser() {
  try { return JSON.parse(localStorage.getItem('elan_user')); } catch { return null; }
}
export function setSession(token, user) {
  localStorage.setItem('elan_token', token);
  localStorage.setItem('elan_user', JSON.stringify(user));
}
export function clearSession() {
  localStorage.removeItem('elan_token');
  localStorage.removeItem('elan_user');
}
