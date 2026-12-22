export const BASE = import.meta.env.VITE_API_URL || "http://localhost:3000/api";

export async function api(path, options = {}) {
    const token = localStorage.getItem("cskh_token");

    const res = await fetch(BASE + path, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(options.headers || {})
        }
    });

    const data = await res
        .json()
        .catch(() => ({
            success: false,
            message: "Phản hồi không hợp lệ"
        }));

    if (!res.ok || data.success === false) {
        throw new Error(data.message || "Có lỗi xảy ra");
    }

    return data.data;
}

export const get = (p) => api(p);

export const post = (p, b) =>
    api(p, {
        method: "POST",
        body: JSON.stringify(b)
    });

export const put = (p, b) =>
    api(p, {
        method: "PUT",
        body: JSON.stringify(b)
    });

export const patch = (p, b) =>
    api(p, {
        method: "PATCH",
        body: JSON.stringify(b)
    });

export const del = (p) =>
    api(p, {
        method: "DELETE"
    });