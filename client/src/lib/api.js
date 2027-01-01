import axios from 'axios';
const apiUrl = import.meta.env.VITE_API_URL;
if (!apiUrl) throw new Error('VITE_API_URL is not configured. Create client/.env from client/.env.example.');
const normalizedApiUrl = apiUrl.replace(/\/+$/, '');
const api = axios.create({ baseURL: normalizedApiUrl.endsWith('/api') ? normalizedApiUrl : `${normalizedApiUrl}/api`, withCredentials: true });
api.interceptors.response.use((r) => r.data.data, (error) => Promise.reject(error.response?.data?.error || { message: 'Unable to reach ResolveCheck. Please try again.' }));
export default api;
