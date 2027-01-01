import axios from 'axios';

const apiUrl = import.meta.env.VITE_API_URL;
if (!apiUrl) throw new Error('VITE_API_URL is not configured. Create client/.env from client/.env.example.');

const normalizedApiUrl = apiUrl.replace(/\/+$/, '');
const baseURL = normalizedApiUrl.endsWith('/api') ? normalizedApiUrl : `${normalizedApiUrl}/api`;
const apiOrigin = baseURL.replace(/\/api$/, '');

const api = axios.create({ baseURL, withCredentials: true });
api.interceptors.response.use(
  (r) => r.data.data,
  (error) => Promise.reject(error.response?.data?.error || { message: 'Unable to reach ResolveCheck. Please try again.' })
);

export function resolveMediaUrl(url) {
  if (!url || typeof url !== 'string') return '';
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/api/')) return `${apiOrigin}${url}`;
  return '';
}

export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

export default api;
