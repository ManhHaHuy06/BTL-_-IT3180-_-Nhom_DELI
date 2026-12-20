import React, { useState } from "react";
import { put } from "../lib/api";
import { getInitials, getUserRoles, ROLE_LABELS } from "../lib/format";
import { Alert, Badge, Button, Field, Panel, useToast } from "../components/ui";

export function ProfilePage({ user, setUser }) {
  const [form, setForm] = useState({
    full_name: user.full_name || "",
    email: user.email || "",
    phone: user.phone || ""
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const toast = useToast();

  const roles = getUserRoles(user);

  const handleSubmit = async e => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const payload = {
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim()
      };
      await put("/customers/me", payload);
      setUser({ ...user, ...payload });
      toast.success("Đã cập nhật thông tin tài khoản.");
    } catch (err) {
      setError(err.message || "Không thể lưu thay đổi.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="profile-layout">
      <Panel title="Thông tin tài khoản" subtitle="Cập nhật thông tin liên hệ cá nhân">
        <div className="profile-summary">
          <span className="profile-avatar-lg" aria-hidden="true">
            {getInitials(user.full_name)}
          </span>
          <div>
            <div className="cell-primary" style={{ fontSize: "var(--text-lg)" }}>
              {user.full_name}
            </div>
            <div className="profile-roles">
              {roles.map(role => (
                <Badge key={role} tone="brand">
                  {ROLE_LABELS[role] || role}
                </Badge>
              ))}
            </div>
          </div>
        </div>

        <Alert>{error}</Alert>

        <form onSubmit={handleSubmit}>
          <Field label="Họ và tên" htmlFor="profile-name" required>
            <input
              id="profile-name"
              name="full_name"
              className="control"
              autoComplete="name"
              required
              value={form.full_name}
              onChange={e => setForm({ ...form, full_name: e.target.value })}
            />
          </Field>

          <Field label="Email" htmlFor="profile-email">
            <input
              id="profile-email"
              name="email"
              type="email"
              className="control"
              autoComplete="email"
              spellCheck={false}
              value={form.email}
              onChange={e => setForm({ ...form, email: e.target.value })}
            />
          </Field>

          <Field label="Số điện thoại" htmlFor="profile-phone">
            <input
              id="profile-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              className="control num"
              autoComplete="tel"
              value={form.phone}
              onChange={e => setForm({ ...form, phone: e.target.value })}
            />
          </Field>

          <div className="form-actions" style={{ justifyContent: "flex-start" }}>
            <Button type="submit" variant="primary" loading={saving}>
              {saving ? "Đang lưu…" : "Lưu thay đổi"}
            </Button>
          </div>
        </form>
      </Panel>
    </div>
  );
}
