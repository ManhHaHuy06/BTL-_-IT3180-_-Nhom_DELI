import React, { useState } from "react";
import { post } from "../lib/api";
import { IconEye, IconEyeOff } from "../components/Icons";
import { Alert, Button, Field } from "../components/ui";

const DEMO_ACCOUNTS = [
  { label: "Quản lý CSKH", email: "quanly.cskh@example.com" },
  { label: "Nhân viên CSKH", email: "cskh.lan@example.com" },
  { label: "Thu ngân", email: "thungan.hoa@example.com" },
  { label: "Giao nhận", email: "shipper.nam@example.com" },
  { label: "Khách hàng", email: "nguyen.van.an@example.com" }
];

export function AuthPage({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({
    login: "",
    password: "",
    full_name: "",
    email: "",
    phone: ""
  });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState("");

  const updateField = (key, value) => {
    setForm(prev => ({ ...prev, [key]: value }));
    if (err) setErr("");
  };

  const handleSubmit = async e => {
    e.preventDefault();
    setErr("");
    setSubmitting(true);

    try {
      const data =
        mode === "login"
          ? await post("/auth/login", {
              login: form.login.trim(),
              password: form.password
            })
          : await post("/auth/register", {
              full_name: form.full_name.trim(),
              email: form.email.trim() || undefined,
              phone: form.phone.trim() || undefined,
              password: form.password
            });

      localStorage.setItem("cskh_token", data.token);
      onLogin(data.user);
    } catch (error) {
      setErr(error.message || "Không thể xác thực. Vui lòng kiểm tra lại thông tin.");
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = email => {
    setMode("login");
    setErr("");
    setForm(prev => ({ ...prev, login: email, password: "password" }));
  };

  return (
    <div className="auth-shell">
      <div className="auth-panel">
        <div className="auth-header">
          <div className="brand-lockup" translate="no">
            <span className="brand-mark" aria-hidden="true">D</span>
            <span className="brand-name">DELI</span>
          </div>

          <h1 className="auth-title">
            {mode === "login" ? "Đăng nhập hệ thống" : "Đăng ký tài khoản hội viên"}
          </h1>
          <p className="auth-desc">
            {mode === "login"
              ? "Quản lý đơn hàng, bán hàng tại quầy, giao nhận và chăm sóc khách hàng."
              : "Tạo tài khoản mới để đặt hàng, tích điểm hội viên và theo dõi hỗ trợ."}
          </p>
        </div>

        <Alert>{err}</Alert>

        <form onSubmit={handleSubmit} noValidate={false}>
          {mode === "register" ? (
            <>
              <Field label="Họ và tên" htmlFor="auth-fullname" required>
                <input
                  id="auth-fullname"
                  name="full_name"
                  className="control"
                  autoComplete="name"
                  placeholder="Ví dụ: Nguyễn Văn An…"
                  required
                  value={form.full_name}
                  onChange={e => updateField("full_name", e.target.value)}
                />
              </Field>

              <Field label="Email" htmlFor="auth-email">
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  className="control"
                  autoComplete="email"
                  spellCheck={false}
                  placeholder="ten@example.com…"
                  value={form.email}
                  onChange={e => updateField("email", e.target.value)}
                />
              </Field>

              <Field
                label="Số điện thoại"
                htmlFor="auth-phone"
                hint="Cần nhập ít nhất email hoặc số điện thoại."
              >
                <input
                  id="auth-phone"
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  className="control"
                  autoComplete="tel"
                  placeholder="0901234567…"
                  value={form.phone}
                  onChange={e => updateField("phone", e.target.value)}
                />
              </Field>
            </>
          ) : (
            <Field label="Email hoặc số điện thoại" htmlFor="auth-login" required>
              <input
                id="auth-login"
                name="login"
                className="control"
                autoComplete="username"
                spellCheck={false}
                placeholder="nguyen.van.an@example.com…"
                required
                value={form.login}
                onChange={e => updateField("login", e.target.value)}
              />
            </Field>
          )}

          <Field
            label="Mật khẩu"
            htmlFor="auth-password"
            required
            hint={mode === "register" ? "Tối thiểu 6 ký tự." : undefined}
          >
            <div className="input-with-icon input-with-trail">
              <input
                id="auth-password"
                name="password"
                type={showPassword ? "text" : "password"}
                className="control"
                style={{ paddingLeft: 12 }}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                placeholder="Nhập mật khẩu…"
                required
                minLength={mode === "register" ? 6 : undefined}
                value={form.password}
                onChange={e => updateField("password", e.target.value)}
              />
              <Button
                variant="ghost"
                size="sm"
                iconOnly
                className="input-trail-btn"
                onClick={() => setShowPassword(v => !v)}
                aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              >
                {showPassword ? <IconEyeOff /> : <IconEye />}
              </Button>
            </div>
          </Field>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={submitting}
          >
            {submitting
              ? mode === "login"
                ? "Đang đăng nhập…"
                : "Đang tạo tài khoản…"
              : mode === "login"
              ? "Đăng nhập"
              : "Tạo tài khoản"}
          </Button>
        </form>

        <div className="auth-switch">
          {mode === "login" ? "Chưa có tài khoản hội viên?" : "Đã có tài khoản?"}{" "}
          <Button
            variant="link"
            size="sm"
            onClick={() => {
              setMode(mode === "login" ? "register" : "login");
              setErr("");
            }}
          >
            {mode === "login" ? "Đăng ký ngay" : "Đăng nhập"}
          </Button>
        </div>

        <div className="demo-box">
          <div className="demo-box-title">Điền nhanh tài khoản mẫu (mật khẩu: password)</div>
          <div className="demo-list">
            {DEMO_ACCOUNTS.map(acc => (
              <button
                key={acc.email}
                type="button"
                className="demo-pill"
                onClick={() => fillDemo(acc.email)}
              >
                {acc.label}
              </button>
            ))}
          </div>
          <div className="demo-hint">
            Chọn một vai trò ở trên để điền sẵn thông tin đăng nhập thử nghiệm.
          </div>
        </div>
      </div>
    </div>
  );
}
