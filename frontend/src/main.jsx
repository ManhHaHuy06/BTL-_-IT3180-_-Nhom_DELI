import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, get, post, put, patch, del } from "./lib/api";
import "./styles.css";

const money = n =>
    new Intl.NumberFormat("vi-VN", {
        style: "currency",
        currency: "VND"
    }).format(Number(n || 0));

const labels = {
    CUSTOMER: "Khách hàng",
    CS_AGENT: "Nhân viên CSKH",
    CS_MANAGER: "Quản lý CSKH",
    DELIVERY_STAFF: "Nhân viên vận chuyển",
    CASHIER: "Nhân viên thu ngân"
};

function useAuth() {
    const [user, setUser] = useState(null);

    useEffect(() => {
        const t = localStorage.getItem("cskh_token");

        if (t)
            api("/auth/me")
                .then(setUser)
                .catch(() =>
                    localStorage.removeItem("cskh_token")
                );
    }, []);

    return [user, setUser];
}

function Login({ onLogin }) {
    const [mode, setMode] = useState("login"),
        [form, setForm] = useState({}),
        [err, setErr] = useState("");

    const submit = async e => {
        e.preventDefault();
        setErr("");

        try {
            const d =
                mode === "login"
                    ? await post("/auth/login", {
                          login: form.login,
                          password: form.password
                      })
                    : await post("/auth/register", form);

            localStorage.setItem("cskh_token", d.token);
            onLogin(d.user);
        } catch (e) {
            setErr(e.message);
        }
    };

    return (
        <div className="auth">
            <form
                className="auth-card"
                onSubmit={submit}
            >
                <div className="brand">
                    DELI
                </div>

                <h1>
                    {mode === "login"
                        ? "Đăng nhập"
                        : "Đăng ký hội viên"}
                </h1>

                {mode === "register" && (
                    <>
                        <input
                            placeholder="Họ và tên"
                            required
                            onChange={e =>
                                setForm({
                                    ...form,
                                    full_name: e.target.value
                                })
                            }
                        />

                        <input
                            placeholder="Email"
                            type="email"
                            onChange={e =>
                                setForm({
                                    ...form,
                                    email: e.target.value
                                })
                            }
                        />

                        <input
                            placeholder="Số điện thoại"
                            onChange={e =>
                                setForm({
                                    ...form,
                                    phone: e.target.value
                                })
                            }
                        />
                    </>
                )}

                {mode === "login" && (
                    <input
                        placeholder="Email hoặc số điện thoại"
                        required
                        onChange={e =>
                            setForm({
                                ...form,
                                login: e.target.value
                            })
                        }
                    />
                )}

                <input
                    placeholder="Mật khẩu"
                    type="password"
                    required
                    onChange={e =>
                        setForm({
                            ...form,
                            password: e.target.value
                        })
                    }
                />

                {err && (
                    <div className="error">
                        {err}
                    </div>
                )}

                <button className="primary">
                    {mode === "login"
                        ? "Đăng nhập"
                        : "Tạo tài khoản"}
                </button>

                <button
                    type="button"
                    className="link"
                    onClick={() =>
                        setMode(
                            mode === "login"
                                ? "register"
                                : "login"
                        )
                    }
                >
                    {mode === "login"
                        ? "Chưa có tài khoản? Đăng ký"
                        : "Đã có tài khoản? Đăng nhập"}
                </button>

                <div className="demo">
                    Tài khoản mẫu:{" "}
                    <b>quanly.cskh@example.com</b> / password
                </div>
            </form>
        </div>
    );
}

function Layout({
    user,
    setUser,
    children,
    onNav,
    active
}) {
    const roles =
        user.roles?.map(x =>
            typeof x === "string"
                ? x
                : x.role_code
        ) || [];

    const nav = [
        [
            "dashboard",
            "Tổng quan",
            ["CS_MANAGER"]
        ],
        [
            "products",
            "Sản phẩm",
            [
                "CUSTOMER",
                "CS_MANAGER",
                "CS_AGENT",
                "CASHIER"
            ]
        ],
        [
            "cart",
            "Giỏ hàng",
            ["CUSTOMER"]
        ],
        [
            "orders",
            "Đơn hàng",
            [
                "CUSTOMER",
                "CS_MANAGER",
                "CS_AGENT",
                "CASHIER"
            ]
        ],
        [
            "support",
            "CSKH & Hỗ trợ",
            [
                "CUSTOMER",
                "CS_AGENT",
                "CS_MANAGER"
            ]
        ],
        [
            "customers",
            "Hội viên",
            [
                "CUSTOMER",
                "CS_AGENT",
                "CS_MANAGER"
            ]
        ],
        [
            "promotions",
            "Khuyến mãi",
            [
                "CUSTOMER",
                "CS_MANAGER"
            ]
        ],
        [
            "delivery",
            "Giao nhận",
            ["DELIVERY_STAFF"]
        ],
        [
            "pos",
            "Bán tại quầy",
            [
                "CASHIER",
                "CS_MANAGER"
            ]
        ],
        [
            "reports",
            "Báo cáo",
            ["CS_MANAGER"]
        ],
        [
            "profile",
            "Tài khoản",
            [
                "CUSTOMER",
                "CS_AGENT",
                "CS_MANAGER",
                "DELIVERY_STAFF",
                "CASHIER"
            ]
        ]
    ];

    return (
        <div className="app">
            <aside>
                <div className="logo">
                    DELI
                </div>

                <div className="role">
                    {roles
                        .map(x => labels[x])
                        .join(" • ")}
                </div>

                {nav
                    .filter(x =>
                        x[2].some(r =>
                            roles.includes(r)
                        )
                    )
                    .map(x => (
                        <button
                            className={
                                active === x[0]
                                    ? "nav active"
                                    : "nav"
                            }
                            onClick={() =>
                                onNav(x[0])
                            }
                            key={x[0]}
                        >
                            {x[1]}
                        </button>
                    ))}

                <button
                    className="nav logout"
                    onClick={() => {
                        localStorage.removeItem(
                            "cskh_token"
                        );
                        setUser(null);
                    }}
                >
                    Đăng xuất
                </button>
            </aside>

            <main>
                <header>
                    <div>
                        <span className="muted">
                            Hệ thống quản lý chăm sóc khách hàng
                        </span>

                        <h2>
                            {
                                nav.find(
                                    x => x[0] === active
                                )?.[1]
                            }
                        </h2>
                    </div>

                    <div className="user">
                        {user.full_name}
                        <small>
                            {roles
                                .map(x => labels[x])
                                .join(", ")}
                        </small>
                    </div>
                </header>

                {children}
            </main>
        </div>
    );
}

function Dashboard() {
    const [d, setD] = useState(null);

    useEffect(() => {
        get("/reports/dashboard").then(setD);
    }, []);

    if (!d)
        return <Loading />;

    return (
        <>
            <div className="grid kpis">
                <K
                    title="Khách hàng"
                    value={d.kpi.customers}
                />

                <K
                    title="Đơn hàng"
                    value={d.kpi.orders}
                />

                <K
                    title="Doanh thu đã thanh toán"
                    value={money(d.kpi.revenue)}
                />

                <K
                    title="Yêu cầu CSKH"
                    value={d.kpi.tickets}
                />
            </div>

            <div className="grid two">
                <Card title="Trạng thái đơn hàng">
                    <table>
                        <thead>
                            <tr>
                                <th>Trạng thái</th>
                                <th>Số lượng</th>
                            </tr>
                        </thead>

                        <tbody>
                            {d.orderStatus.map(x => (
                                <tr>
                                    <td>{x.label}</td>
                                    <td>{x.value}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Card>

                <Card title="Hiệu suất nhân viên CSKH">
                    <table>
                        <thead>
                            <tr>
                                <th>Nhân viên</th>
                                <th>Ticket</th>
                                <th>Đã xử lý</th>
                                <th>Điểm</th>
                            </tr>
                        </thead>

                        <tbody>
                            {d.agents.map(x => (
                                <tr>
                                    <td>{x.agent_name}</td>
                                    <td>
                                        {x.assigned_ticket_count}
                                    </td>
                                    <td>
                                        {x.resolved_ticket_count}
                                    </td>
                                    <td>
                                        {x.average_customer_rating}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Card>
            </div>
        </>
    );
}

const K = ({ title, value }) => (
    <div className="card kpi">
        <span>{title}</span>
        <b>{value}</b>
    </div>
);

const Card = ({ title, children }) => (
    <section className="card">
        <h3>{title}</h3>
        {children}
    </section>
);

const Loading = () => (
    <div className="card">
        Đang tải dữ liệu...
    </div>
);

function Products({ user }) {
    const [items, setItems] = useState([]),
        [q, setQ] = useState(""),
        [cats, setCats] = useState([]),
        [cart, setCart] = useState([]);

    const roles =
        user.roles?.map(x =>
            x.role_code || x
        ) || [];

    const load = () =>
        get(
            `/products?q=${encodeURIComponent(q)}&status=ALL`
        ).then(d => setItems(d.items));

    useEffect(() => {
        load();
        get("/products/categories").then(setCats);
    }, []);

    const add = async id => {
        try {
            await post("/cart/items", {
                product_id: id,
                quantity: 1
            });

            alert("Đã thêm vào giỏ");
        } catch (e) {
            alert(e.message);
        }
    };

    return (
        <>
            <div className="toolbar">
                <input
                    placeholder="Tìm sản phẩm, SKU, mã vạch..."
                    value={q}
                    onChange={e =>
                        setQ(e.target.value)
                    }
                />

                <button onClick={load}>
                    Tìm kiếm
                </button>
            </div>

            <div className="product-grid">
                {items.map(p => (
                    <div
                        className="product card"
                        key={p.product_id}
                    >
                        <div className="product-img">
                            {p.image_url ? (
                                <img src={p.image_url} />
                            ) : (
                                p.product_name[0]
                            )}
                        </div>

                        <div className="tag">
                            {p.category_name}
                        </div>

                        <h3>{p.product_name}</h3>

                        <div className="muted">
                            {p.sku} • {p.unit}
                        </div>

                        <strong>
                            {money(p.sale_price)}
                        </strong>

                        <div
                            className={
                                p.stock_quantity
                                    ? "stock"
                                    : "out"
                            }
                        >
                            {p.stock_quantity
                                ? `Còn ${p.stock_quantity}`
                                : "Hết hàng"}
                        </div>

                        {roles.includes("CUSTOMER") &&
                            p.stock_quantity > 0 && (
                                <button
                                    className="primary"
                                    onClick={() =>
                                        add(p.product_id)
                                    }
                                >
                                    Thêm vào giỏ
                                </button>
                            )}
                    </div>
                ))}
            </div>
        </>
    );
}

function Cart() {
    const [c, setC] = useState(null),
        [f, setF] = useState({});

    const load = () =>
        get("/cart").then(setC);

    useEffect(() => {
        load();
    }, []);

    if (!c)
        return <Loading />;

    const checkout = async () => {
        try {
            const d = await post("/orders", {
                items: c.items.map(i => ({
                    product_id: i.product_id,
                    quantity: i.quantity
                })),
                recipient_name: f.recipient_name,
                recipient_phone: f.recipient_phone,
                delivery_address: f.delivery_address,
                note: f.note,
                payment_method: "ONLINE_GATEWAY",
                promotion_code: f.promotion_code,
                points_to_use: Number(
                    f.points_to_use || 0
                )
            });

            alert(
                `Đặt hàng thành công: ${d.order_code}`
            );

            load();
        } catch (e) {
            alert(e.message);
        }
    };

    return (
        <div className="grid two">
            <Card title="Giỏ hàng">
                {!c.items.length ? (
                    <p>Giỏ hàng đang trống.</p>
                ) : (
                    c.items.map(i => (
                        <div className="cart-line">
                            <div>
                                <b>{i.product_name}</b>

                                <small>
                                    {money(i.sale_price)} • tồn{" "}
                                    {i.stock_quantity}
                                </small>
                            </div>

                            <div>
                                <input
                                    type="number"
                                    min="1"
                                    max={i.stock_quantity}
                                    value={i.quantity}
                                    onChange={async e => {
                                        await put(
                                            `/cart/items/${i.cart_item_id}`,
                                            {
                                                quantity:
                                                    Number(
                                                        e.target
                                                            .value
                                                    )
                                            }
                                        );

                                        load();
                                    }}
                                />

                                <button
                                    onClick={async () => {
                                        await del(
                                            `/cart/items/${i.cart_item_id}`
                                        );

                                        load();
                                    }}
                                >
                                    Xóa
                                </button>
                            </div>
                        </div>
                    ))
                )}

                <hr />

                <div className="total">
                    {money(c.total)}
                </div>
            </Card>

            <Card title="Thông tin nhận hàng">
                <input
                    placeholder="Tên người nhận"
                    onChange={e =>
                        setF({
                            ...f,
                            recipient_name:
                                e.target.value
                        })
                    }
                />

                <input
                    placeholder="Số điện thoại"
                    onChange={e =>
                        setF({
                            ...f,
                            recipient_phone:
                                e.target.value
                        })
                    }
                />

                <textarea
                    placeholder="Địa chỉ giao hàng"
                    onChange={e =>
                        setF({
                            ...f,
                            delivery_address:
                                e.target.value
                        })
                    }
                />

                <input
                    placeholder="Mã khuyến mãi"
                    onChange={e =>
                        setF({
                            ...f,
                            promotion_code:
                                e.target.value
                        })
                    }
                />

                <input
                    type="number"
                    min="0"
                    placeholder="Điểm muốn sử dụng (1 điểm = 1.000đ)"
                    onChange={e =>
                        setF({
                            ...f,
                            points_to_use:
                                e.target.value
                        })
                    }
                />

                <textarea
                    placeholder="Ghi chú"
                    onChange={e =>
                        setF({
                            ...f,
                            note: e.target.value
                        })
                    }
                />

                <button
                    disabled={!c.items.length}
                    className="primary"
                    onClick={checkout}
                >
                    Đặt hàng & thanh toán
                </button>
            </Card>
        </div>
    );
}

function Orders({ user }) {
    const [rows, setRows] = useState([]),
        [selected, setSelected] = useState(null),
        [updating, setUpdating] = useState(false);

    const load = () =>
        get("/orders").then(setRows);

    useEffect(() => {
        load();
    }, []);

    const isShipper =
        user.roles?.some(
            x =>
                (x.role_code || x) ===
                "DELIVERY_STAFF"
        );

    const nextDeliveryStatus = d => {
        if (d?.delivery_status === "ASSIGNED")
            return "PICKED_UP";

        if (d?.delivery_status === "PICKED_UP")
            return "DELIVERING";

        if (d?.delivery_status === "DELIVERING")
            return "DELIVERED";

        return null;
    };

    const deliveryLabel = d => {
        if (d?.delivery_status === "ASSIGNED")
            return "Nhận hàng";

        if (d?.delivery_status === "PICKED_UP")
            return "Bắt đầu giao";

        if (d?.delivery_status === "DELIVERING")
            return "Xác nhận đã giao";

        return null;
    };

    const updateDelivery = async () => {
        const d = selected?.delivery;
        const status = nextDeliveryStatus(d);

        if (!d || !status)
            return;

        try {
            setUpdating(true);

            await patch(
                `/delivery/${d.delivery_id}`,
                { status }
            );

            const detail = await get(
                `/orders/${selected.order.order_id}`
            );

            setSelected(detail);
            load();
        } catch (e) {
            alert(e.message);
        } finally {
            setUpdating(false);
        }
    };

    return (
        <>
            <Card title="Danh sách đơn hàng">
                <table>
                    <thead>
                        <tr>
                            <th>Mã</th>
                            <th>Khách hàng</th>
                            <th>Kênh</th>
                            <th>Trạng thái</th>
                            <th>Thanh toán</th>
                            <th>Tổng</th>
                            <th></th>
                        </tr>
                    </thead>

                    <tbody>
                        {rows.map(o => (
                            <tr key={o.order_id}>
                                <td>{o.order_code}</td>

                                <td>
                                    {o.customer_name ||
                                        "Khách lẻ"}
                                </td>

                                <td>
                                    {o.order_channel}
                                </td>

                                <td>
                                    <span className="status">
                                        {o.order_status}
                                    </span>
                                </td>

                                <td>
                                    {o.payment_status}
                                </td>

                                <td>
                                    {money(
                                        o.total_amount
                                    )}
                                </td>

                                <td>
                                    <button
                                        onClick={() =>
                                            get(
                                                `/orders/${o.order_id}`
                                            ).then(
                                                setSelected
                                            )
                                        }
                                    >
                                        Chi tiết
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </Card>

            {selected && (
                <Modal
                    title={`Đơn ${selected.order.order_code}`}
                    close={() =>
                        setSelected(null)
                    }
                >
                    <p>
                        <b>Người nhận:</b>{" "}
                        {selected.order
                            .recipient_name ||
                            "—"}{" "}
                        {selected.order
                            .recipient_phone || ""}
                    </p>

                    <p>
                        <b>Địa chỉ:</b>{" "}
                        {selected.order
                            .delivery_address ||
                            "—"}
                    </p>

                    <table>
                        <tbody>
                            {selected.items.map(i => (
                                <tr
                                    key={
                                        i.order_item_id
                                    }
                                >
                                    <td>
                                        {
                                            i.product_name_snapshot
                                        }
                                    </td>

                                    <td>
                                        x{i.quantity}
                                    </td>

                                    <td>
                                        {money(
                                            i.line_total
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    <hr />

                    <b>
                        Tổng:{" "}
                        {money(
                            selected.order
                                .total_amount
                        )}
                    </b>

                    {isShipper &&
                        selected.delivery &&
                        deliveryLabel(
                            selected.delivery
                        ) && (
                            <button
                                className="primary"
                                disabled={updating}
                                onClick={
                                    updateDelivery
                                }
                            >
                                {updating
                                    ? "Đang cập nhật..."
                                    : deliveryLabel(
                                          selected.delivery
                                      )}
                            </button>
                        )}

                    {user.roles?.some(
                        x =>
                            (x.role_code || x) ===
                            "CUSTOMER"
                    ) &&
                        selected.order
                            .payment_status ===
                            "PENDING" && (
                            <button
                                className="primary"
                                onClick={async () => {
                                    await post(
                                        `/orders/${selected.order.order_id}/pay`,
                                        {}
                                    );

                                    load();
                                    setSelected(null);
                                }}
                            >
                                Thanh toán demo
                            </button>
                        )}
                </Modal>
            )}
        </>
    );
}

function Support({ user }) {
    const [tickets, setTickets] = useState([]),
        [sel, setSel] = useState(null),
        [msg, setMsg] = useState(""),
        [newT, setNewT] = useState(false);

    const load = () =>
        get("/support/tickets").then(
            setTickets
        );

    useEffect(() => {
        load();
    }, []);

    const send = async () => {
        if (!msg.trim())
            return;

        await post(
            `/support/tickets/${sel.ticket.ticket_id}/messages`,
            { content: msg }
        );

        setMsg("");

        setSel(
            await get(
                `/support/tickets/${sel.ticket.ticket_id}`
            )
        );

        load();
    };

    return (
        <>
            <div className="grid two">
                <Card title="Yêu cầu hỗ trợ">
                    <button
                        className="primary"
                        onClick={() =>
                            setNewT(true)
                        }
                    >
                        + Tạo yêu cầu
                    </button>

                    {tickets.map(t => (
                        <div
                            className="ticket"
                            onClick={() =>
                                get(
                                    `/support/tickets/${t.ticket_id}`
                                ).then(setSel)
                            }
                        >
                            <b>{t.ticket_code}</b>
                            <span>{t.subject}</span>
                            <small>
                                {t.status} •{" "}
                                {t.priority}
                            </small>
                        </div>
                    ))}
                </Card>

                {sel ? (
                    <Card title={sel.ticket.subject}>
                        <div className="chat">
                            {sel.messages.map(m => (
                                <div
                                    className={
                                        m.sender_id ===
                                        user.user_id
                                            ? "mine"
                                            : "theirs"
                                    }
                                >
                                    <b>
                                        {
                                            m.sender_name
                                        }
                                    </b>

                                    <p>
                                        {m.content}
                                    </p>

                                    <small>
                                        {m.sent_at}
                                    </small>
                                </div>
                            ))}
                        </div>

                        <div className="composer">
                            <input
                                value={msg}
                                onChange={e =>
                                    setMsg(
                                        e.target.value
                                    )
                                }
                                placeholder="Nhập tin nhắn..."
                            />

                            <button
                                onClick={send}
                            >
                                Gửi
                            </button>
                        </div>
                    </Card>
                ) : (
                    <Card title="Hội thoại">
                        Chọn một yêu cầu để xem nội dung.
                    </Card>
                )}
            </div>

            {newT && (
                <NewTicket
                    close={() =>
                        setNewT(false)
                    }
                    done={load}
                />
            )}
        </>
    );
}

function NewTicket({ close, done }) {
    const [f, setF] = useState({});

    return (
        <Modal
            title="Tạo yêu cầu CSKH"
            close={close}
        >
            <input
                placeholder="Tiêu đề"
                onChange={e =>
                    setF({
                        ...f,
                        subject: e.target.value
                    })
                }
            />

            <select
                onChange={e =>
                    setF({
                        ...f,
                        ticket_type:
                            e.target.value
                    })
                }
            >
                <option value="INFORMATION">
                    Thông tin
                </option>

                <option value="ORDER_SUPPORT">
                    Hỗ trợ đơn hàng
                </option>

                <option value="COMPLAINT">
                    Khiếu nại
                </option>

                <option value="RETURN_REFUND">
                    Đổi trả/hoàn tiền
                </option>
            </select>

            <textarea
                placeholder="Nội dung"
                onChange={e =>
                    setF({
                        ...f,
                        content: e.target.value
                    })
                }
            />

            <button
                className="primary"
                onClick={async () => {
                    await post(
                        "/support/tickets",
                        { ...f }
                    );

                    done();
                    close();
                }}
            >
                Tạo yêu cầu
            </button>
        </Modal>
    );
}

function Customers() {
    const [q, setQ] = useState(""),
        [rows, setRows] = useState([]);

    const load = () =>
        get(
            `/customers?q=${encodeURIComponent(q)}`
        ).then(setRows);

    useEffect(() => {
        load();
    }, []);

    return (
        <>
            <div className="toolbar">
                <input
                    value={q}
                    onChange={e =>
                        setQ(e.target.value)
                    }
                    placeholder="Tên, email, điện thoại, mã hội viên"
                />

                <button onClick={load}>
                    Tra cứu
                </button>
            </div>

            <Card title="Danh sách hội viên">
                <table>
                    <thead>
                        <tr>
                            <th>Mã hội viên</th>
                            <th>Họ tên</th>
                            <th>Liên hệ</th>
                            <th>Hạng</th>
                            <th>Điểm</th>
                            <th>Tổng chi</th>
                        </tr>
                    </thead>

                    <tbody>
                        {rows.map(x => (
                            <tr>
                                <td>
                                    {x.member_code}
                                </td>

                                <td>
                                    {x.full_name}
                                </td>

                                <td>
                                    {x.phone}
                                    <br />
                                    {x.email}
                                </td>

                                <td>
                                    {x.membership_tier}
                                </td>

                                <td>
                                    {x.loyalty_points}
                                </td>

                                <td>
                                    {money(
                                        x.total_spent
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </Card>
        </>
    );
}

function Promotions({ user }) {
    const [rows, setRows] = useState([]),
        [show, setShow] = useState(false);

    const load = () =>
        get("/promotions").then(setRows);

    useEffect(() => {
        load();
    }, []);

    return (
        <>
            <div className="toolbar">
                {user.roles?.some(
                    x =>
                        (x.role_code || x) ===
                        "CS_MANAGER"
                ) && (
                    <button
                        className="primary"
                        onClick={() =>
                            setShow(true)
                        }
                    >
                        + Tạo khuyến mãi
                    </button>
                )}
            </div>

            <Card title="Chương trình khuyến mãi">
                <table>
                    <thead>
                        <tr>
                            <th>Mã</th>
                            <th>Tên</th>
                            <th>Loại</th>
                            <th>Điều kiện</th>
                            <th>Thời gian</th>
                            <th>Trạng thái</th>
                        </tr>
                    </thead>

                    <tbody>
                        {rows.map(p => (
                            <tr>
                                <td>
                                    <b>
                                        {
                                            p.promotion_code
                                        }
                                    </b>
                                </td>

                                <td>
                                    {
                                        p.promotion_name
                                    }
                                    <br />
                                    <small>
                                        {
                                            p.description
                                        }
                                    </small>
                                </td>

                                <td>
                                    {
                                        p.promotion_type
                                    }
                                </td>

                                <td>
                                    {money(
                                        p.minimum_order_amount
                                    )}
                                </td>

                                <td>
                                    {p.start_at}
                                    <br />
                                    {p.end_at}
                                </td>

                                <td>
                                    {p.status}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </Card>

            {show && (
                <Promo
                    close={() =>
                        setShow(false)
                    }
                    done={load}
                />
            )}
        </>
    );
}

function Promo({ close, done }) {
    const [f, setF] = useState({
        promotion_type: "PERCENT",
        status: "ACTIVE",
        minimum_order_amount: 0
    });

    return (
        <Modal
            title="Tạo chương trình"
            close={close}
        >
            <input
                placeholder="Mã khuyến mãi"
                onChange={e =>
                    setF({
                        ...f,
                        promotion_code:
                            e.target.value
                    })
                }
            />

            <input
                placeholder="Tên chương trình"
                onChange={e =>
                    setF({
                        ...f,
                        promotion_name:
                            e.target.value
                    })
                }
            />

            <select
                value={f.promotion_type}
                onChange={e =>
                    setF({
                        ...f,
                        promotion_type:
                            e.target.value
                    })
                }
            >
                <option>PERCENT</option>
                <option>FIXED_AMOUNT</option>
                <option>FREE_SHIPPING</option>
            </select>

            <input
                type="number"
                placeholder="Giá trị giảm"
                onChange={e =>
                    setF({
                        ...f,
                        discount_value:
                            e.target.value
                    })
                }
            />

            <input
                type="number"
                placeholder="Đơn tối thiểu"
                onChange={e =>
                    setF({
                        ...f,
                        minimum_order_amount:
                            e.target.value
                    })
                }
            />

            <input
                type="datetime-local"
                onChange={e =>
                    setF({
                        ...f,
                        start_at:
                            e.target.value.replace(
                                "T",
                                " "
                            )
                    })
                }
            />

            <input
                type="datetime-local"
                onChange={e =>
                    setF({
                        ...f,
                        end_at:
                            e.target.value.replace(
                                "T",
                                " "
                            )
                    })
                }
            />

            <button
                className="primary"
                onClick={async () => {
                    await post(
                        "/promotions",
                        f
                    );

                    done();
                    close();
                }}
            >
                Lưu
            </button>
        </Modal>
    );
}

function Delivery({ user }) {
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(false);

    const load = async () => {
        try {
            setLoading(true);

            const data = await get("/delivery");

            setRows(data);
        } catch (e) {
            alert(e.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load();
    }, []);

    const update = async (
        delivery,
        status
    ) => {
        try {
            await patch(
                `/delivery/${delivery.delivery_id}`,
                {
                    status: status
                }
            );

            await load();
        } catch (e) {
            alert(e.message);
        }
    };

    const getNextStatus = status => {
        if (status === "ASSIGNED") {
            return "PICKED_UP";
        }

        if (status === "PICKED_UP") {
            return "DELIVERING";
        }

        if (status === "DELIVERING") {
            return "DELIVERED";
        }

        return null;
    };

    const getButtonText = status => {
        if (status === "ASSIGNED") {
            return "Nhận hàng";
        }

        if (status === "PICKED_UP") {
            return "Bắt đầu giao";
        }

        if (status === "DELIVERING") {
            return "Đã giao";
        }

        return "";
    };

    return (
        <Card title="Đơn giao nhận">
            {loading ? (
                <Loading />
            ) : (
                <table>
                    <thead>
                        <tr>
                            <th>Đơn</th>
                            <th>Người nhận</th>
                            <th>Địa chỉ</th>
                            <th>Tổng tiền</th>
                            <th>Trạng thái</th>
                            <th>Nhân viên vận chuyển</th>
                            <th>Thao tác</th>
                        </tr>
                    </thead>

                    <tbody>
                        {rows.length === 0 ? (
                            <tr>
                                <td colSpan="7">
                                    Không có đơn giao hàng
                                </td>
                            </tr>
                        ) : (
                            rows.map(d => {
                                const nextStatus =
                                    getNextStatus(
                                        d.delivery_status
                                    );

                                return (
                                    <tr
                                        key={
                                            d.delivery_id
                                        }
                                    >
                                        <td>
                                            <b>
                                                {
                                                    d.order_code
                                                }
                                            </b>
                                        </td>

                                        <td>
                                            {
                                                d.recipient_name
                                            }
                                            <br />
                                            {
                                                d.recipient_phone
                                            }
                                        </td>

                                        <td>
                                            {
                                                d.delivery_address
                                            }
                                        </td>

                                        <td>
                                            {money(
                                                d.total_amount
                                            )}
                                        </td>

                                        <td>
                                            <span className="status">
                                                {
                                                    d.delivery_status
                                                }
                                            </span>
                                        </td>

                                        <td>
                                            {
                                                d.delivery_staff_name ||
                                                "Chưa phân công"
                                            }
                                        </td>

                                        <td>
                                            {nextStatus && (
                                                <button
                                                    onClick={() =>
                                                        update(
                                                            d,
                                                            nextStatus
                                                        )
                                                    }
                                                >
                                                    {getButtonText(
                                                        d.delivery_status
                                                    )}
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            )}
        </Card>
    );
}

function POS() {
    const [products, setProducts] = useState([]),
        [items, setItems] = useState([]),
        [q, setQ] = useState(""),
        [customer, setCustomer] = useState(""),
        [customers, setCustomers] = useState([]);

    useEffect(() => {
        get("/products?status=ACTIVE").then(
            d => setProducts(d.items)
        );
    }, []);

    const add = p =>
        setItems([
            ...items,
            {
                product_id: p.product_id,
                name: p.product_name,
                price: p.sale_price,
                quantity: 1
            }
        ]);

    const sale = async () => {
        await post("/pos/sale", {
            customer_id: customer || null,
            items,
            payment_method: "CASH"
        });

        alert("Thanh toán thành công");
        setItems([]);
    };

    return (
        <div className="grid two">
            <Card title="Sản phẩm tại quầy">
                <input
                    placeholder="Tìm nhanh"
                    value={q}
                    onChange={e =>
                        setQ(e.target.value)
                    }
                />

                {products
                    .filter(
                        p =>
                            p.product_name
                                .toLowerCase()
                                .includes(
                                    q.toLowerCase()
                                ) ||
                            p.sku
                                .toLowerCase()
                                .includes(
                                    q.toLowerCase()
                                )
                    )
                    .map(p => (
                        <div className="pos-product">
                            <span>
                                {p.product_name}
                                <small>
                                    {money(
                                        p.sale_price
                                    )}
                                </small>
                            </span>

                            <button
                                onClick={() =>
                                    add(p)
                                }
                            >
                                +
                            </button>
                        </div>
                    ))}
            </Card>

            <Card title="Hóa đơn">
                <input
                    placeholder="Mã khách hàng (ID)"
                    value={customer}
                    onChange={e =>
                        setCustomer(
                            e.target.value
                        )
                    }
                />

                {items.map(i => (
                    <div className="line">
                        <span>
                            {i.name} x{i.quantity}
                        </span>

                        <b>
                            {money(
                                i.price *
                                    i.quantity
                            )}
                        </b>
                    </div>
                ))}

                <hr />

                <div className="total">
                    {money(
                        items.reduce(
                            (s, i) =>
                                s +
                                i.price *
                                    i.quantity,
                            0
                        )
                    )}
                </div>

                <button
                    disabled={!items.length}
                    className="primary"
                    onClick={sale}
                >
                    Thanh toán tiền mặt
                </button>
            </Card>
        </div>
    );
}

function Reports() {
    return <Dashboard />;
}

function Profile({ user, setUser }) {
    const [f, setF] = useState({
        full_name: user.full_name,
        email: user.email || "",
        phone: user.phone || ""
    });

    return (
        <Card title="Thông tin tài khoản">
            <div className="form">
                <input
                    value={f.full_name}
                    onChange={e =>
                        setF({
                            ...f,
                            full_name:
                                e.target.value
                        })
                    }
                />

                <input
                    value={f.email}
                    onChange={e =>
                        setF({
                            ...f,
                            email: e.target.value
                        })
                    }
                />

                <input
                    value={f.phone}
                    onChange={e =>
                        setF({
                            ...f,
                            phone: e.target.value
                        })
                    }
                />

                <button
                    className="primary"
                    onClick={async () => {
                        await put(
                            "/customers/me",
                            f
                        );

                        setUser({
                            ...user,
                            ...f
                        });

                        alert("Đã cập nhật");
                    }}
                >
                    Lưu thay đổi
                </button>
            </div>
        </Card>
    );
}

function Modal({
    title,
    close,
    children
}) {
    return (
        <div className="overlay">
            <div className="modal">
                <div className="modal-head">
                    <h3>{title}</h3>

                    <button onClick={close}>
                        ×
                    </button>
                </div>

                {children}
            </div>
        </div>
    );
}

function App() {
    const [user, setUser] = useAuth();
    const [active, setActive] = useState("");

    useEffect(() => {
        if (user && !active) {
            const rs =
                user.roles?.map(
                    x => x.role_code || x
                ) || [];

            setActive(
                rs.includes("CS_MANAGER")
                    ? "dashboard"
                    : rs.includes("CUSTOMER")
                    ? "products"
                    : rs.includes(
                          "DELIVERY_STAFF"
                      )
                    ? "delivery"
                    : rs.includes("CASHIER")
                    ? "pos"
                    : "support"
            );
        }
    }, [user, active]);

    if (!user)
        return <Login onLogin={setUser} />;

    let page =
        {
            dashboard: <Dashboard />,
            products: (
                <Products user={user} />
            ),
            cart: <Cart />,
            orders: (
                <Orders user={user} />
            ),
            support: (
                <Support user={user} />
            ),
            customers: <Customers />,
            promotions: (
                <Promotions user={user} />
            ),
            delivery: (
                <Delivery user={user} />
            ),
            pos: <POS />,
            reports: <Reports />,
            profile: (
                <Profile
                    user={user}
                    setUser={setUser}
                />
            )
        }[active] || <Loading />;

    return (
        <Layout
            user={user}
            setUser={setUser}
            onNav={setActive}
            active={active}
        >
            {page}
        </Layout>
    );
}

createRoot(
    document.getElementById("root")
).render(<App />);