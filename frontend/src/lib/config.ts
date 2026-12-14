const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
export const API_BASE_URL = rawApiUrl.endsWith("/api")
  ? rawApiUrl
  : `${rawApiUrl.replace(/\/+$/, "")}/api`;
