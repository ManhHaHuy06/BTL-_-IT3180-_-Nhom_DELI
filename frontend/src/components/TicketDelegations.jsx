import React, { useEffect, useState } from "react";
import { get, patch, post } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { Alert, Badge, Button, Field, Modal, useToast } from "./ui";

export function DelegateTicket({ ticket, onClose, onSuccess }) {
  const [staff, setStaff] = useState(null);
  const [recipient, setRecipient] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    get("/support/delegates").then(setStaff).catch(err => setError(err.message));
  }, []);

  async function submit(e) {
    e.preventDefault();
    if (saving || !recipient || !note.trim()) return;
    setSaving(true);
    try {
      const person = await post(`/support/tickets/${ticket.ticket_id}/delegate`, {
        recipient_id: Number(recipient), note: note.trim()
      });
      onSuccess(person);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal title="Ủy quyền xử lý" subtitle={ticket.ticket_code} onClose={() => !saving && onClose()}>
      <form onSubmit={submit}>
        <Alert>{error}</Alert>
        <Field label="Người nhận xử lý" htmlFor="delegate-agent" required>
          <select id="delegate-agent" className="control" required value={recipient}
            onChange={e => setRecipient(e.target.value)} disabled={saving || !staff?.length}>
            <option value="">{!staff ? "Đang tải…" : staff.length ? "Chọn nhân viên" : "Không có nhân viên phù hợp"}</option>
            {staff?.map(person => (
              <option key={person.user_id} value={person.user_id}>{person.full_name} · #{person.user_id}</option>
            ))}
          </select>
        </Field>
        <Field label="Lời nhắn nội bộ" htmlFor="delegate-note" required
          hint="Chỉ bạn và người nhận xem được lời nhắn này.">
          <textarea id="delegate-note" className="control" rows={4} required maxLength={2000}
            placeholder="Tóm tắt vấn đề, việc đã làm và việc cần tiếp tục…"
            value={note} disabled={saving} onChange={e => setNote(e.target.value)} />
        </Field>
        <p className="text-secondary">Người nhận sẽ phụ trách ticket ngay khi bạn xác nhận.</p>
        <div className="form-actions">
          <Button disabled={saving} onClick={onClose}>Hủy</Button>
          <Button type="submit" variant="primary" loading={saving} disabled={!recipient || !note.trim()}>
            Xác nhận ủy quyền
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function DelegationInbox({ userId, onSelect, revision, connected }) {
  const [unread, setUnread] = useState(0);
  const [folder, setFolder] = useState(null);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const toast = useToast();
  const open = !!folder;
  useEffect(() => {
    let active = true;
    async function refresh() {
      if (document.hidden) return;
      try {
        const data = await get(open ? "/support/delegations" : "/support/delegations/unread");
        if (!active) return;
        if (open) {
          setRows(data);
          setUnread(data.filter(row => row.recipient_id === userId && !row.read_at).length);
        } else setUnread(data);
        setError("");
      } catch (err) {
        if (active) setError(err.message);
      }
    }
    refresh();
    const timer = connected ? null : setInterval(refresh, 10000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [open, userId, revision, connected]);

  const incoming = folder === "received";
  const visible = rows?.filter(row => {
    if ((incoming ? row.recipient_id : row.sender_id) !== userId) return false;
    return [row.ticket_code, row.subject, row.sender_name, row.recipient_name, row.note]
      .some(value => value.toLowerCase().includes(search.trim().toLowerCase()));
  });

  function close() {
    setFolder(null);
    setSearch("");
    setRows(null);
  }

  async function select(row) {
    if (incoming && !row.read_at) {
      try {
        await patch(`/support/delegations/${row.delegation_id}/read`, {});
      } catch {
        toast.error("Chưa thể đánh dấu lời nhắn đã đọc.");
      }
    }
    close();
    onSelect(row.ticket_id);
  }

  return (
    <>
      <Button size="sm" onClick={() => setFolder("received")}>
        Ủy quyền {unread > 0 && <Badge tone="info">{unread}</Badge>}
      </Button>
      {open && (
        <Modal title="Tin nhắn ủy quyền" onClose={close}>
          <div className="delegation-list">
            <div className="cs-request-tags">
              <Button aria-pressed={incoming} variant={incoming ? "primary" : "secondary"}
                onClick={() => setFolder("received")}>Đã nhận ({unread} chưa đọc)</Button>
              <Button aria-pressed={!incoming} variant={!incoming ? "primary" : "secondary"}
                onClick={() => setFolder("sent")}>Đã gửi</Button>
            </div>
            <input className="control" type="search" aria-label="Tìm tin nhắn ủy quyền"
              placeholder="Tìm mã ticket, nhân viên hoặc nội dung…"
              value={search} onChange={e => setSearch(e.target.value)} />
            <Alert>{error}</Alert>
            {!rows && !error && <p>Đang tải…</p>}
            {visible?.length === 0 && <p>{search ? "Không tìm thấy lời nhắn phù hợp." : "Chưa có lời nhắn trong mục này."}</p>}
            {visible?.map(row => (
              <article className="delegation-entry" key={row.delegation_id}>
                <div className="cs-kv-row">
                  <strong>{incoming ? "Từ " + row.sender_name : "Đến " + row.recipient_name}</strong>
                  <span>{formatDateTime(row.created_at)}</span>
                </div>
                <strong>{row.ticket_code} · {row.subject}</strong>
                <div className="cs-request-message">{row.note}</div>
                <div className="cs-kv-row">
                  <span>{row.read_at ? "Đã đọc" : "Chưa đọc"}</span>
                  <Button size="sm" onClick={() => select(row)}>Mở ticket</Button>
                </div>
              </article>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
