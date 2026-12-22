import React, { useState } from "react";
import { post } from "../lib/api";
import { Alert, Button, Field, Modal } from "./ui";

export function AddAddressModal({ firstAddress, onClose, onSaved }) {
  const [ward, setWard] = useState("");
  const [line, setLine] = useState("");
  const [isDefault, setIsDefault] = useState(firstAddress);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    if (!ward || !line.trim() || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const saved = await post("/customers/me/addresses", {
        address_line: line.trim(), ward, is_default: isDefault
      });
      onSaved(saved.address_id);
      onClose();
    } catch (err) {
      setError(err.message || "Không thể lưu địa chỉ giao hàng.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title="Thêm địa chỉ giao hàng" onClose={() => !submitting && onClose()}>
      <Alert>{error}</Alert>
      <form onSubmit={handleSubmit}>
        <div className="form-grid-2">
          <Field label="Thành phố" htmlFor="addr-province">
            <input id="addr-province" className="control" value="Hà Nội" readOnly />
          </Field>
          <Field label="Phường" htmlFor="addr-ward" required>
            <select id="addr-ward" className="control" value={ward} required autoFocus
              onChange={e => setWard(e.target.value)}>
              <option value="" disabled>Chọn phường</option>
              <option>Phường Hai Bà Trưng</option>
              <option>Phường Hoàng Mai</option>
              <option>Phường Đống Đa</option>
            </select>
          </Field>
        </div>
        <Field label="Số nhà, tên đường" htmlFor="addr-line" required
          hint="Tên người nhận và số điện thoại được lấy từ tài khoản của bạn.">
          <input id="addr-line" className="control" value={line} maxLength={255} required
            placeholder="Ví dụ: 25 ngõ 12 phố Huế" onChange={e => setLine(e.target.value)} />
        </Field>
        <label className="address-default">
          <input type="checkbox" checked={isDefault} disabled={firstAddress}
            onChange={e => setIsDefault(e.target.checked)} />
          Đặt làm địa chỉ mặc định
        </label>
        <div className="form-actions">
          <Button onClick={onClose} disabled={submitting}>
            Hủy
          </Button>
          <Button type="submit" variant="primary" loading={submitting} disabled={!ward || !line.trim()}>
            {submitting ? "Đang lưu…" : "Lưu địa chỉ"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
