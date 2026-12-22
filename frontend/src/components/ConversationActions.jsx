import React, { useState } from "react";
import { post } from "../lib/api";
import { Button, Modal, useToast } from "./ui";
import { IconPhone, IconStar } from "./Icons";

export function ConversationActions({ ticketId, review, onSaved }) {
  const [dialog, setDialog] = useState("");
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function submit(event) {
    event.preventDefault();
    if (busy || review || !rating) return;
    const value = { rating, comment: comment.trim() };
    try {
      setBusy(true);
      await post(`/support/tickets/${ticketId}/review`, value);
      onSaved(value);
      setDialog("");
      toast.success("Cảm ơn bạn đã đánh giá chất lượng hỗ trợ.");
    } catch (err) {
      toast.error(err.message || "Không thể gửi đánh giá.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="sm" onClick={() => setDialog("review")} aria-haspopup="dialog">
        <IconStar />{review ? "Đã đánh giá · " + review.rating + "/5" : "Đánh giá"}
      </Button>
      <Button size="sm" variant="primary" onClick={() => setDialog("contact")} aria-haspopup="dialog">
        <IconPhone />Liên hệ trực tiếp
      </Button>
      {dialog === "contact" && (
        <Modal title="Liên hệ trực tiếp" size="sm" onClose={() => setDialog("")}>
          <div className="cs-contact-info">
            <strong>Bộ phận chăm sóc khách hàng</strong>
            <a href="tel:0001003918">0001003918</a>
          </div>
        </Modal>
      )}
      {dialog === "review" && (
        <Modal title={review ? "Đánh giá của bạn" : "Đánh giá chất lượng hỗ trợ"} size="sm"
          onClose={() => !busy && setDialog("")}>
          {review ? (
            <div className="cs-review-body">
              <strong>{review.rating}/5 sao</strong>
              {review.comment && <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{review.comment}</p>}
            </div>
          ) : (
            <form className="cs-review-body" onSubmit={submit}>
              <div role="group" aria-label="Chọn số sao" className="cs-review-stars">
                {[1, 2, 3, 4, 5].map(n => (
                  <button type="button" key={n} aria-label={n + " sao"} aria-pressed={rating === n}
                    disabled={busy} className={n <= rating ? "filled" : ""} onClick={() => setRating(n)}>
                    <IconStar />
                  </button>
                ))}
                <strong>{rating || "–"}/5</strong>
              </div>
              <label htmlFor="support-comment">Nhận xét (không bắt buộc)</label>
              <textarea id="support-comment" rows={4} maxLength={1000} className="control"
                value={comment} disabled={busy} onChange={e => setComment(e.target.value)} />
              <p className="text-secondary">Bạn chỉ có thể đánh giá cuộc hội thoại này một lần.</p>
              <Button type="submit" variant="primary" disabled={!rating || busy} loading={busy}>Gửi đánh giá</Button>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
