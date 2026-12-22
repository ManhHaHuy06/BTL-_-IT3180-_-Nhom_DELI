-- ================================================================
-- DU LIEU MAU CHO DATABASE HT_QUAN_LY_CSKH
-- Chay file 01_schema.sql truoc khi chay file nay.
-- Du lieu nay danh cho moi truong hoc tap/phat trien.
-- ================================================================

USE HT_QUAN_LY_CSKH;
START TRANSACTION;

-- Hash bcrypt mau ben duoi dung cho chuoi mat khau "password".
-- Chi dung trong moi truong hoc tap; hay tao hash moi bang backend truoc khi dua len production.
INSERT INTO users (email, phone, password_hash, full_name, status) VALUES
    ('quanly.cskh@example.com', '0901000001', '$2b$10$lmOdW4DAcF6sGoCm7x3wBOb/mNpee6sr1c6j8LtTIrxLy/BDunA7S', 'Nguyen Thi Minh Anh', 'ACTIVE'),
    ('cskh.lan@example.com',    '0901000002', '$2b$10$WMpXgVeuYfm/9buS27TuuuF/rlZZthZ9vOWsfrw36k/TDgaTZYW0m', 'Tran Thi Lan', 'ACTIVE'),
    ('shipper.nam@example.com', '0901000003', '$2b$10$ufzHTKNXNGmpxJTsrtongenN2lPXuX9gPyH5j8SByFg6pYv0NKHna', 'Le Van Nam', 'ACTIVE'),
    ('thungan.hoa@example.com', '0901000004', '$2b$10$Hqb8Qj0/28vT62tFRQeiiuhvYIgqfLwB3Kc9kYU8A8LlrzN9q5gqq', 'Pham Thi Hoa', 'ACTIVE'),
    ('nguyen.van.an@example.com', '0902000001', '$2b$10$6PY5Pr8pvTuMOiKGkzXHVOOnCCrlNkIXF2gvN/2IC52vX8yB8o8hy', 'Nguyen Van An', 'ACTIVE'),
    ('tran.thi.binh@example.com', '0902000002', '$2b$10$.6JbkC6HYhJZzMdQuWWh5ulfyuve687H78Z7psCCX6ddz5caOnTDK', 'Tran Thi Binh', 'ACTIVE'),
    ('le.quang.huy@example.com',  '0902000003', '$2b$10$tjW52Q3KBp1VlenYr52eQ.2oF1gXpAIk9gioB8goU4uyHMQBhaxiy', 'Le Quang Huy', 'ACTIVE'),
    ('cskh.mai@example.com', NULL, '$2b$10$Tkw3wyNxGxACcwAL4f.9ru8U27y2skcSIlVAVmyvV.b8KOiVU1XzG', 'Nguyễn Thị Mai', 'ACTIVE');

SET @manager_id = (SELECT user_id FROM users WHERE email = 'quanly.cskh@example.com');
SET @agent_id = (SELECT user_id FROM users WHERE email = 'cskh.lan@example.com');
SET @mai_id = (SELECT user_id FROM users WHERE email = 'cskh.mai@example.com');
SET @shipper_id = (SELECT user_id FROM users WHERE email = 'shipper.nam@example.com');
SET @cashier_id = (SELECT user_id FROM users WHERE email = 'thungan.hoa@example.com');
SET @customer_an_id = (SELECT user_id FROM users WHERE email = 'nguyen.van.an@example.com');
SET @customer_binh_id = (SELECT user_id FROM users WHERE email = 'tran.thi.binh@example.com');
SET @customer_huy_id = (SELECT user_id FROM users WHERE email = 'le.quang.huy@example.com');

INSERT INTO user_roles (user_id, role_id)
SELECT @manager_id, role_id FROM roles WHERE role_code = 'CS_MANAGER'
UNION ALL SELECT @agent_id, role_id FROM roles WHERE role_code = 'CS_AGENT'
UNION ALL SELECT @mai_id, role_id FROM roles WHERE role_code = 'CS_AGENT'
UNION ALL SELECT @shipper_id, role_id FROM roles WHERE role_code = 'DELIVERY_STAFF'
UNION ALL SELECT @cashier_id, role_id FROM roles WHERE role_code = 'CASHIER'
UNION ALL SELECT @customer_an_id, role_id FROM roles WHERE role_code = 'CUSTOMER'
UNION ALL SELECT @customer_binh_id, role_id FROM roles WHERE role_code = 'CUSTOMER'
UNION ALL SELECT @customer_huy_id, role_id FROM roles WHERE role_code = 'CUSTOMER';

INSERT INTO customer_profiles
    (customer_id, member_code, date_of_birth, gender, membership_tier, loyalty_points, total_spent, joined_at)
VALUES
    (@customer_an_id, 'MEM000001', '1998-05-15', 'MALE', 'GOLD', 125, 2850000.00, '2025-01-10 09:00:00'),
    (@customer_binh_id, 'MEM000002', '1996-11-20', 'FEMALE', 'SILVER', 60, 980000.00, '2025-06-01 10:00:00'),
    (@customer_huy_id, 'MEM000003', '2001-02-28', 'MALE', 'STANDARD', 10, 250000.00, '2026-01-05 08:30:00');

INSERT INTO customer_addresses
    (customer_id, recipient_name, recipient_phone, address_line, ward, district, province, is_default)
VALUES
    (@customer_an_id, 'Nguyen Van An', '0902000001', '123 Duong Nguyen Hue', 'Ben Nghe', 'Quan 1', 'TP. Ho Chi Minh', TRUE),
    (@customer_an_id, 'Nguyen Van An', '0902000001', '15 Duong So 8', 'Linh Trung', 'Thu Duc', 'TP. Ho Chi Minh', FALSE),
    (@customer_binh_id, 'Tran Thi Binh', '0902000002', '45 Duong Le Loi', 'Hai Chau 1', 'Hai Chau', 'Da Nang', TRUE),
    (@customer_huy_id, 'Le Quang Huy', '0902000003', '88 Duong Tran Phu', 'Loc Tho', 'Nha Trang', 'Khanh Hoa', TRUE);

-- Danh muc va san pham
INSERT INTO categories (category_name, description) VALUES
    ('Thuc pham kho', 'Cac san pham luong thuc va thuc pham dong goi'),
    ('Do uong', 'Nuoc giai khat va do uong dong chai'),
    ('Cham soc ca nhan', 'San pham cham soc suc khoe va ve sinh ca nhan'),
    ('Gia dung', 'Vat dung tieu dung trong gia dinh');

SET @food_category_id = (SELECT category_id FROM categories WHERE category_name = 'Thuc pham kho');
SET @drink_category_id = (SELECT category_id FROM categories WHERE category_name = 'Do uong');
SET @personal_category_id = (SELECT category_id FROM categories WHERE category_name = 'Cham soc ca nhan');
SET @household_category_id = (SELECT category_id FROM categories WHERE category_name = 'Gia dung');

INSERT INTO products
    (category_id, sku, barcode, product_name, description, unit, sale_price, stock_quantity, status)
VALUES
    (@food_category_id, 'GAO-ST25-5KG', '8930000000011', 'Gao ST25 5kg', 'Gao thom ST25 dong goi 5kg', 'Tui', 185000.00, 80, 'ACTIVE'),
    (@food_category_id, 'MI-HAOHAO-30', '8930000000012', 'Mi Hao Hao tom chua cay 30 goi', 'Thung 30 goi mi an lien', 'Thung', 125000.00, 120, 'ACTIVE'),
    (@drink_category_id, 'COCA-330ML-24', '8930000000013', 'Coca Cola 330ml 24 lon', 'Thung nuoc ngot 24 lon', 'Thung', 210000.00, 50, 'ACTIVE'),
    (@drink_category_id, 'NUOC-SUOI-500', '8930000000014', 'Nuoc suoi 500ml', 'Nuoc uong dong chai 500ml', 'Chai', 7000.00, 500, 'ACTIVE'),
    (@personal_category_id, 'KEM-DANH-RANG', '8930000000015', 'Kem danh rang 180g', 'Kem danh rang bao ve rang mieng', 'Hop', 39000.00, 100, 'ACTIVE'),
    (@personal_category_id, 'DAU-GOI-650', '8930000000016', 'Dau goi 650g', 'Dau goi cham soc toc', 'Chai', 99000.00, 70, 'ACTIVE'),
    (@household_category_id, 'NUOC-RUA-CHEN', '8930000000017', 'Nuoc rua chen 750ml', 'Nuoc rua chen huong chanh', 'Chai', 45000.00, 90, 'ACTIVE'),
    (@household_category_id, 'GIAY-VE-SINH-10', '8930000000018', 'Giay ve sinh 10 cuon', 'Giay ve sinh mem 10 cuon', 'Bich', 68000.00, 0, 'OUT_OF_STOCK');

SET @rice_id = (SELECT product_id FROM products WHERE sku = 'GAO-ST25-5KG');
SET @noodle_id = (SELECT product_id FROM products WHERE sku = 'MI-HAOHAO-30');
SET @coke_id = (SELECT product_id FROM products WHERE sku = 'COCA-330ML-24');
SET @water_id = (SELECT product_id FROM products WHERE sku = 'NUOC-SUOI-500');
SET @toothpaste_id = (SELECT product_id FROM products WHERE sku = 'KEM-DANH-RANG');
SET @shampoo_id = (SELECT product_id FROM products WHERE sku = 'DAU-GOI-650');
SET @dishwash_id = (SELECT product_id FROM products WHERE sku = 'NUOC-RUA-CHEN');

INSERT INTO inventory_transactions (product_id, transaction_type, quantity_change, reference_type, note, created_by) VALUES
    (@rice_id, 'IMPORT', 80, 'INITIAL_DATA', 'Ton kho khoi tao', @manager_id),
    (@noodle_id, 'IMPORT', 120, 'INITIAL_DATA', 'Ton kho khoi tao', @manager_id),
    (@coke_id, 'IMPORT', 50, 'INITIAL_DATA', 'Ton kho khoi tao', @manager_id),
    (@water_id, 'IMPORT', 500, 'INITIAL_DATA', 'Ton kho khoi tao', @manager_id),
    (@toothpaste_id, 'IMPORT', 100, 'INITIAL_DATA', 'Ton kho khoi tao', @manager_id),
    (@shampoo_id, 'IMPORT', 70, 'INITIAL_DATA', 'Ton kho khoi tao', @manager_id),
    (@dishwash_id, 'IMPORT', 90, 'INITIAL_DATA', 'Ton kho khoi tao', @manager_id);

-- Khuyen mai
INSERT INTO promotions
    (promotion_code, promotion_name, description, promotion_type, discount_value,
     max_discount_amount, minimum_order_amount, start_at, end_at, usage_limit,
     usage_per_customer, member_tier_required, status, created_by)
VALUES
    ('WELCOME10', 'Giam 10% don hang dau tien', 'Giam toi da 50000 dong cho don tu 200000 dong',
     'PERCENT', 10.00, 50000.00, 200000.00, '2026-01-01 00:00:00', '2026-12-31 23:59:59',
     1000, 1, NULL, 'ACTIVE', @manager_id),
    ('GOLD50K', 'Uu dai hoi vien Gold', 'Giam 50000 dong cho don tu 500000 dong',
     'FIXED_AMOUNT', 50000.00, NULL, 500000.00, '2026-01-01 00:00:00', '2026-12-31 23:59:59',
     NULL, 2, 'GOLD', 'ACTIVE', @manager_id),
    ('FREESHIP', 'Mien phi giao hang', 'Mien phi giao hang cho don tu 300000 dong',
     'FREE_SHIPPING', 0.00, NULL, 300000.00, '2026-01-01 00:00:00', '2026-12-31 23:59:59',
     NULL, NULL, NULL, 'ACTIVE', @manager_id);

SET @welcome_promotion_id = (SELECT promotion_id FROM promotions WHERE promotion_code = 'WELCOME10');
SET @gold_promotion_id = (SELECT promotion_id FROM promotions WHERE promotion_code = 'GOLD50K');

INSERT INTO promotion_products (promotion_id, product_id) VALUES
    (@welcome_promotion_id, @toothpaste_id),
    (@welcome_promotion_id, @shampoo_id);

-- Gio hang dang hoat dong cua khach hang Binh
INSERT INTO carts (customer_id, status) VALUES (@customer_binh_id, 'ACTIVE');
SET @binh_cart_id = LAST_INSERT_ID();
INSERT INTO cart_items (cart_id, product_id, quantity) VALUES
    (@binh_cart_id, @coke_id, 1),
    (@binh_cart_id, @dishwash_id, 2);

-- Don online da giao thanh cong cua khach An
INSERT INTO orders
    (order_code, customer_id, order_channel, order_status, payment_status,
     recipient_name, recipient_phone, delivery_address, subtotal_amount,
     promotion_discount, points_discount, shipping_fee, total_amount,
     note, created_at, confirmed_at, completed_at)
VALUES
    ('ORD-20260920-0001', @customer_an_id, 'ONLINE', 'DELIVERED', 'PAID',
     'Nguyen Van An', '0902000001', '123 Duong Nguyen Hue, Ben Nghe, Quan 1, TP. Ho Chi Minh',
     631000.00, 50000.00, 25000.00, 0.00, 556000.00,
     'Giao hang trong gio hanh chinh', '2026-09-18 09:15:00', '2026-09-18 09:20:00', '2026-09-18 15:40:00');
SET @order_online_id = LAST_INSERT_ID();

INSERT INTO order_items (order_id, product_id, sku_snapshot, product_name_snapshot, unit_price, quantity, discount_amount, line_total) VALUES
    (@order_online_id, @rice_id, 'GAO-ST25-5KG', 'Gao ST25 5kg', 185000.00, 2, 0.00, 370000.00),
    (@order_online_id, @shampoo_id, 'DAU-GOI-650', 'Dau goi 650g', 99000.00, 1, 50000.00, 49000.00),
    (@order_online_id, @coke_id, 'COCA-330ML-24', 'Coca Cola 330ml 24 lon', 210000.00, 1, 0.00, 210000.00);
SET @online_shampoo_item_id = (SELECT order_item_id FROM order_items WHERE order_id = @order_online_id AND product_id = @shampoo_id);

INSERT INTO payments (order_id, payment_method, amount, payment_status, provider_name, transaction_code, paid_at) VALUES
    (@order_online_id, 'ONLINE_GATEWAY', 556000.00, 'SUCCESS', 'VNPay', 'VNPAY-DEMO-202609180001', '2026-09-18 09:16:00');

INSERT INTO order_promotion_usages (order_id, promotion_id, discount_amount, used_at) VALUES
    (@order_online_id, @gold_promotion_id, 50000.00, '2026-09-18 09:15:00');

INSERT INTO loyalty_transactions (customer_id, order_id, transaction_type, points, balance_after, description, created_by, created_at) VALUES
    (@customer_an_id, @order_online_id, 'REDEEM', -25, 100, 'Su dung 25 diem cho don ORD-20260920-0001', NULL, '2026-09-18 09:15:00'),
    (@customer_an_id, @order_online_id, 'EARN', 25, 125, 'Cong diem cho don ORD-20260920-0001', NULL, '2026-09-18 15:40:00');

INSERT INTO inventory_transactions (product_id, transaction_type, quantity_change, reference_type, reference_id, note, created_by, created_at) VALUES
    (@rice_id, 'SALE', -2, 'ORDER', @order_online_id, 'Ban hang online', NULL, '2026-09-18 09:15:00'),
    (@shampoo_id, 'SALE', -1, 'ORDER', @order_online_id, 'Ban hang online', NULL, '2026-09-18 09:15:00'),
    (@coke_id, 'SALE', -1, 'ORDER', @order_online_id, 'Ban hang online', NULL, '2026-09-18 09:15:00');

INSERT INTO order_status_histories (order_id, old_status, new_status, note, updated_by, created_at) VALUES
    (@order_online_id, NULL, 'PENDING_PAYMENT', 'Tao don hang', @customer_an_id, '2026-09-18 09:15:00'),
    (@order_online_id, 'PENDING_PAYMENT', 'CONFIRMED', 'Thanh toan thanh cong', NULL, '2026-09-18 09:16:00'),
    (@order_online_id, 'CONFIRMED', 'READY_FOR_DELIVERY', 'Don da san sang giao', @manager_id, '2026-09-18 11:00:00'),
    (@order_online_id, 'READY_FOR_DELIVERY', 'DELIVERING', 'Nhan vien van chuyen da nhan don', @shipper_id, '2026-09-18 13:30:00'),
    (@order_online_id, 'DELIVERING', 'DELIVERED', 'Giao hang thanh cong', @shipper_id, '2026-09-18 15:40:00');

INSERT INTO deliveries (order_id, delivery_staff_id, delivery_status, assigned_at, picked_up_at, delivered_at, proof_image_url) VALUES
    (@order_online_id, @shipper_id, 'DELIVERED', '2026-09-18 11:10:00', '2026-09-18 13:30:00', '2026-09-18 15:40:00', 'https://example.com/proof/ORD-20260920-0001.jpg');
SET @delivery_id = LAST_INSERT_ID();

INSERT INTO delivery_status_histories (delivery_id, status, note, updated_by, created_at) VALUES
    (@delivery_id, 'ASSIGNED', 'Da phan cong giao hang', @manager_id, '2026-09-18 11:10:00'),
    (@delivery_id, 'PICKED_UP', 'Da lay hang tai cua hang', @shipper_id, '2026-09-18 13:30:00'),
    (@delivery_id, 'DELIVERING', 'Dang giao hang', @shipper_id, '2026-09-18 14:10:00'),
    (@delivery_id, 'DELIVERED', 'Khach da nhan hang', @shipper_id, '2026-09-18 15:40:00');

-- Hoa don mua tai quay cua khach Binh
INSERT INTO orders
    (order_code, customer_id, cashier_id, order_channel, order_status, payment_status,
     subtotal_amount, promotion_discount, points_discount, shipping_fee, total_amount,
     created_at, confirmed_at, completed_at)
VALUES
    ('POS-20260920-0001', @customer_binh_id, @cashier_id, 'POS', 'COMPLETED', 'PAID',
     164000.00, 0.00, 10000.00, 0.00, 154000.00,
     '2026-09-19 18:10:00', '2026-09-19 18:10:00', '2026-09-19 18:12:00');
SET @order_pos_id = LAST_INSERT_ID();

INSERT INTO order_items (order_id, product_id, sku_snapshot, product_name_snapshot, unit_price, quantity, discount_amount, line_total) VALUES
    (@order_pos_id, @noodle_id, 'MI-HAOHAO-30', 'Mi Hao Hao tom chua cay 30 goi', 125000.00, 1, 0.00, 125000.00),
    (@order_pos_id, @toothpaste_id, 'KEM-DANH-RANG', 'Kem danh rang 180g', 39000.00, 1, 0.00, 39000.00);

INSERT INTO payments (order_id, payment_method, amount, payment_status, transaction_code, paid_at) VALUES
    (@order_pos_id, 'CASH', 154000.00, 'SUCCESS', 'CASH-POS-202609190001', '2026-09-19 18:12:00');

INSERT INTO loyalty_transactions (customer_id, order_id, transaction_type, points, balance_after, description, created_by, created_at) VALUES
    (@customer_binh_id, @order_pos_id, 'REDEEM', -10, 50, 'Su dung 10 diem tai quay', @cashier_id, '2026-09-19 18:10:00'),
    (@customer_binh_id, @order_pos_id, 'EARN', 10, 60, 'Cong diem mua hang tai quay', @cashier_id, '2026-09-19 18:12:00');

INSERT INTO inventory_transactions (product_id, transaction_type, quantity_change, reference_type, reference_id, note, created_by, created_at) VALUES
    (@noodle_id, 'SALE', -1, 'ORDER', @order_pos_id, 'Ban hang tai quay', @cashier_id, '2026-09-19 18:12:00'),
    (@toothpaste_id, 'SALE', -1, 'ORDER', @order_pos_id, 'Ban hang tai quay', @cashier_id, '2026-09-19 18:12:00');

-- Cap nhat ton kho hien tai sau cac giao dich mau ben tren.
UPDATE products SET stock_quantity = stock_quantity - 2 WHERE product_id = @rice_id;
UPDATE products SET stock_quantity = stock_quantity - 1 WHERE product_id IN (@noodle_id, @coke_id, @toothpaste_id, @shampoo_id);

-- Danh gia don hang va san pham
INSERT INTO order_reviews (order_id, customer_id, rating, comment, created_at) VALUES
    (@order_online_id, @customer_an_id, 5, 'Giao hang nhanh, hang hoa dong goi can than.', '2026-09-18 19:00:00');

INSERT INTO product_reviews (product_id, customer_id, order_item_id, rating, comment, status, created_at) VALUES
    (@shampoo_id, @customer_an_id, @online_shampoo_item_id, 5, 'San pham dung tot, dung nhu mo ta.', 'APPROVED', '2026-09-18 19:05:00');

-- Ticket CSKH va hoi thoai mau
INSERT INTO support_tickets
    (ticket_code, customer_id, order_id, assigned_agent_id, ticket_type, subject, status, priority, resolution_note, closed_at, created_at, updated_at)
VALUES
    ('TKT-20260920-0001', @customer_an_id, @order_online_id, @agent_id, 'ORDER_SUPPORT',
     'Can xuat hoa don dien tu cho don hang', 'CLOSED', 'LOW',
     'Da gui hoa don dien tu qua email cua khach hang.', '2026-09-19 09:30:00',
     '2026-09-18 16:00:00', '2026-09-19 09:30:00'),
    ('TKT-20260920-0002', @customer_huy_id, NULL, NULL, 'INFORMATION',
     'Hoi ve chuong trinh khuyen mai', 'OPEN', 'MEDIUM', NULL, NULL,
     '2026-09-20 08:15:00', '2026-09-20 08:15:00');

SET @closed_ticket_id = (SELECT ticket_id FROM support_tickets WHERE ticket_code = 'TKT-20260920-0001');
SET @open_ticket_id = (SELECT ticket_id FROM support_tickets WHERE ticket_code = 'TKT-20260920-0002');

INSERT INTO support_messages (ticket_id, sender_id, message_type, content, sent_at, read_at) VALUES
    (@closed_ticket_id, @customer_an_id, 'TEXT', 'Toi can hoa don dien tu cua don hang vua giao.', '2026-09-18 16:00:00', '2026-09-18 16:05:00'),
    (@closed_ticket_id, @agent_id, 'TEXT', 'Chao anh An, em da kiem tra va se gui hoa don den email cua anh.', '2026-09-18 16:08:00', '2026-09-18 16:10:00'),
    (@closed_ticket_id, @agent_id, 'TEXT', 'Hoa don da duoc gui. Anh vui long kiem tra hop thu giup em.', '2026-09-19 09:25:00', '2026-09-19 09:30:00'),
    (@open_ticket_id, @customer_huy_id, 'TEXT', 'Cho toi hoi ma FREESHIP ap dung cho don hang tu bao nhieu tien?', '2026-09-20 08:15:00', NULL);

INSERT INTO ticket_reviews (ticket_id, customer_id, rating, comment, created_at) VALUES
    (@closed_ticket_id, @customer_an_id, 5, 'Nhan vien ho tro nhanh va ro rang.', '2026-09-19 10:00:00');

INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, new_data, created_at) VALUES
    (@manager_id, 'CREATE_PROMOTION', 'promotions', @welcome_promotion_id,
     JSON_OBJECT('promotion_code', 'WELCOME10', 'status', 'ACTIVE'), '2026-01-01 08:00:00'),
    (@shipper_id, 'UPDATE_DELIVERY_STATUS', 'deliveries', @delivery_id,
     JSON_OBJECT('delivery_status', 'DELIVERED'), '2026-09-18 15:40:00'),
    (@agent_id, 'CLOSE_TICKET', 'support_tickets', @closed_ticket_id,
     JSON_OBJECT('status', 'CLOSED'), '2026-09-19 09:30:00');

COMMIT;

-- Kiem tra nhanh sau khi import:
-- SELECT * FROM vw_customer_purchase_summary;
-- SELECT * FROM vw_product_review_summary;
-- SELECT * FROM vw_cskh_agent_performance;

-- Initialize existing conversations once, without marking new messages as read.
INSERT IGNORE INTO ticket_reads (ticket_id, staff_id, last_message_id)
SELECT t.ticket_id, staff.user_id, MAX(m.message_id)
FROM support_tickets t
JOIN support_messages m ON m.ticket_id = t.ticket_id
CROSS JOIN (
    SELECT DISTINCT ur.user_id FROM user_roles ur JOIN roles r ON r.role_id = ur.role_id
    WHERE r.role_code IN ('CS_AGENT', 'CS_MANAGER')
) staff
WHERE m.read_at IS NOT NULL OR (m.sender_id <> t.customer_id AND m.message_type <> 'SYSTEM')
GROUP BY t.ticket_id, staff.user_id;
