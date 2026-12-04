import axios from "axios";

// localStorage + Authorization header (decision log B11 -- the original's
// pattern; the XSS trade-off is documented there, httpOnly cookies are future
// scope).
export const AUTH_TOKEN_STORAGE_KEY = "spidr_token";

const client = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? "http://localhost:4000/api",
});

client.interceptors.request.use((config) => {
  const token = localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default client;
