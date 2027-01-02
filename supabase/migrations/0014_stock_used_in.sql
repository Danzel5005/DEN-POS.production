-- ============================================================================
-- Migration 0014: menu yang memakai tiap bahan baku, untuk halaman Isi Stok.
--
-- Berisi ID menu (stock_items.item_id dengan item_type 'menu'), dikirim POS.
-- NULL = POS versi lama yang belum mengirimnya. Takaran resep tidak disimpan.
-- Hak baca mengikuti policy stock_roles_read_items (purchasing dan admin).
-- ============================================================================

alter table stock_items add column if not exists used_in text[];
