# HTML CSS Layout Guide

Tai lieu nay tong hop cach nhin bo cuc HTML va CSS theo kieu de hoc nhanh, de hieu.

## 1. Y tuong tong quat

Khi lam giao dien, hay tuong tuong trang web la cac hop long nhau:

1. `html` la toan bo tai lieu.
2. `body` la vung hien thi tat ca noi dung tren man hinh.
3. Ben trong `body`, ta chia thanh cac khu vuc lon nhu `header`, `main`, `aside`, `footer`.
4. Ben trong tung khu vuc lon, ta chia tiep thanh cac khoi nho bang `section`, `article`, `div`, `nav`, `form`, ...
5. CSS se quy dinh cach cac hop do hien thi: nam ngang, nam doc, co gian cach, rong bao nhieu, cao bao nhieu, can giua hay khong.

## 2. Layout Tong Quat

Day la layout tong quat pho bien:

```text
+------------------------------------------------------------------+
|                           body                                   |
|                                                                  |
|  +------------------------------------------------------------+  |
|  |                         header                             |  |
|  |  logo | title | nav menu                                  |  |
|  +------------------------------------------------------------+  |
|                                                                  |
|  +------------------------------------------------------------+  |
|  |                          main                              |  |
|  |                                                            |  |
|  |  +--------------------------+  +------------------------+  |  |
|  |  |         section          |  |         aside          |  |  |
|  |  |  article / cards / form  |  |  ads / info / filter   |  |  |
|  |  +--------------------------+  +------------------------+  |  |
|  |                                                            |  |
|  |  +------------------------------------------------------+  |  |
|  |  |                   another section                    |  |  |
|  |  |         gallery / table / content list              |  |  |
|  |  +------------------------------------------------------+  |  |
|  +------------------------------------------------------------+  |
|                                                                  |
|  +------------------------------------------------------------+  |
|  |                         footer                             |  |
|  |                  copyright / contact                       |  |
|  +------------------------------------------------------------+  |
+------------------------------------------------------------------+
```

## 3. DOM Tree Tong Quat

DOM tree la cay cau truc HTML trong trinh duyet.

```text
html
|- head
|  |- meta
|  |- title
|  |- link
|  |- script
|- body
   |- header
   |  |- div.logo
   |  |- h1
   |  |- nav
   |     |- a
   |     |- a
   |     |- a
   |- main
   |  |- section.hero
   |  |  |- h2
   |  |  |- p
   |  |  |- button
   |  |- section.content
   |  |  |- article.card
   |  |  |  |- img
   |  |  |  |- h3
   |  |  |  |- p
   |  |  |- article.card
   |  |  |- article.card
   |  |- aside
   |     |- h3
   |     |- ul
   |        |- li
   |        |- li
   |- footer
      |- p
```

## 4. Vai Tro Cua Tung The Layout

### `html`

- La the goc cua tai lieu.
- Bao quanh toan bo trang.

### `head`

- Chua thong tin cau hinh.
- Thuong co `meta`, `title`, `link`, `script`.
- Khong phai noi dung chinh hien len trang.

### `body`

- Chua tat ca noi dung nguoi dung thay.

### `header`

- Vung dau trang.
- Thuong chua logo, ten web, menu.

### `nav`

- Khu vuc menu dieu huong.
- Thuong chua danh sach link.

### `main`

- Noi dung chinh cua trang.
- Moi trang thuong chi co 1 `main`.

### `section`

- Mot nhom noi dung co cung chu de.
- Vi du: `section` san pham, `section` tin tuc, `section` cards.

### `article`

- Mot khoi noi dung co the dung tuong doi doc lap.
- Vi du: bai viet, 1 card san pham, 1 bai blog, 1 muc tin.

### `aside`

- Noi dung phu.
- Vi du: bo loc, quang cao, thong tin ben le.

### `footer`

- Chan trang.
- Thuong chua ban quyen, lien he, thong tin cuoi.

### `div`

- Hop chung, dung khi khong co the semantic nao phu hop hon.

## 5. Cac Mau Layout Pho Bien

### Layout 1 cot

```text
header
main
footer
```

Dung cho:

- landing page don gian
- bai viet don
- form nho

### Layout 2 cot

```text
header
main
|- content
|- aside
footer
```

Dung cho:

- trang tin tuc
- trang blog
- dashboard co bo loc

### Layout grid card

```text
header
main
|- section.card-board
   |- card
   |- card
   |- card
   |- card
footer
```

Dung cho:

- bo san pham
- gallery anh
- danh sach phim
- danh sach bai hoc

## 6. CSS Box Model

Moi phan tu HTML deu co the hieu la 1 cai hop:

```text
margin
  border
    padding
      content
```

### `content`

- Noi dung that su: chu, anh, button...

### `padding`

- Khoang cach ben trong hop.
- Day noi dung ra xa vien.

### `border`

- Vien cua hop.

### `margin`

- Khoang cach ben ngoai hop.
- Tao khoang cach voi phan tu khac.

## 7. Vi Du De Phan Biet Margin va Padding

```text
+--------------------------------------+
|              margin                  |
|   +------------------------------+   |
|   |           border             |   |
|   |   +----------------------+   |   |
|   |   |       padding        |   |   |
|   |   |   +--------------+   |   |   |
|   |   |   |   content    |   |   |   |
|   |   |   +--------------+   |   |   |
|   |   +----------------------+   |   |
|   +------------------------------+   |
+--------------------------------------+
```

Nho nhanh:

- `padding` = trong
- `margin` = ngoai

## 8. Cac Kieu CSS Layout Quan Trong Nhat

### 8.1 `display: block`

- Moi phan tu chiem tron 1 dong.
- Vi du: `div`, `p`, `section`, `article`.

### 8.2 `display: inline`

- Nam tren cung 1 dong.
- Khong de set width, height de dang.
- Vi du: `span`, `a`.

### 8.3 `display: inline-block`

- Nam cung dong nhu `inline`.
- Van co the set `width`, `height`.

### 8.4 `display: flex`

- Cuc ky quan trong de xep bo cuc 1 chieu.
- Dung de can ngang, can doc, chia khoang, sap xep item.

Vi du:

```css
.container {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 16px;
}
```

Y nghia:

- `display: flex` bien hop thanh flex container
- `justify-content` can theo truc ngang
- `align-items` can theo truc doc
- `gap` tao khoang cach giua cac item

Layout minh hoa:

```text
+--------------------------------------+
|                                      |
|     [item]  [item]  [item]           |
|                                      |
+--------------------------------------+
```

### 8.5 `display: grid`

- Manh khi can bo cuc 2 chieu: hang va cot.
- Hop voi dashboard, gallery, layout chia o.

Vi du:

```css
.grid {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 16px;
}
```

Layout minh hoa:

```text
+--------------------------------------+
|  [1]   [2]   [3]                     |
|  [4]   [5]   [6]                     |
+--------------------------------------+
```

## 9. Cac CSS Component Can Hoc Dau Tien

Day la danh sach component CSS can nam de hoc layout:

### 9.1 Container

Nhiem vu:

- Gioi han do rong
- Can giua noi dung
- Tao padding tong

Mau:

```css
.container {
  width: 90%;
  max-width: 1200px;
  margin: 0 auto;
}
```

### 9.2 Header

Nhiem vu:

- Chua logo, title, menu

Mau:

```css
header {
  padding: 20px;
  background: #222;
  color: white;
}
```

### 9.3 Navbar

Nhiem vu:

- Xep cac link thanh hang

Mau:

```css
nav {
  display: flex;
  gap: 16px;
}
```

### 9.4 Main Content

Nhiem vu:

- Chua noi dung chinh

Mau:

```css
main {
  padding: 24px;
}
```

### 9.5 Sidebar / Aside

Nhiem vu:

- Chua thong tin phu

Mau:

```css
aside {
  padding: 16px;
  background: #f3f3f3;
}
```

### 9.6 Card

Nhiem vu:

- Dung de hien thi khoi nho lap lai

Mau:

```css
.card {
  padding: 16px;
  border-radius: 12px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  background: white;
}
```

### 9.7 Button

Nhiem vu:

- Tao hanh dong cho nguoi dung

Mau:

```css
button {
  padding: 10px 16px;
  border: none;
  border-radius: 8px;
  cursor: pointer;
}
```

### 9.8 Form Area

Nhiem vu:

- Xep label, input, button

Mau:

```css
form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
```

## 10. Tu Duy Hoc Layout

Khi nhin mot giao dien, hay tach nhu sau:

1. Khu lon nhat la gi
2. Ben trong co bao nhieu cot
3. Moi cot chua nhung hop nao
4. Cac hop xep bang `block`, `flex`, hay `grid`
5. Khoang cach tao bang `margin`, `padding`, hay `gap`

Vi du khi nhin mot trang:

```text
Trang
|- header
|- main
|  |- hero
|  |- product grid
|  |- sidebar
|- footer
```

Sau do moi nghi toi CSS.

## 11. Quy Tac Chon The HTML Cho Dung

Hay uu tien semantic HTML:

- dung `header` cho dau trang
- dung `nav` cho menu
- dung `main` cho noi dung chinh
- dung `section` cho 1 nhom cung chu de
- dung `article` cho 1 khoi co the tach rieng
- dung `aside` cho noi dung phu
- dung `footer` cho chan trang
- chi dung `div` khi khong co the semantic nao tot hon

## 12. So Do Mot Trang Day Du

```text
body
|- header
|  |- logo
|  |- nav
|- main
|  |- section.hero
|  |  |- h1
|  |  |- p
|  |  |- button
|  |- section.cards
|  |  |- article.card
|  |  |- article.card
|  |  |- article.card
|  |- aside
|     |- h3
|     |- ul
|- footer
   |- p
```

## 13. Vi Du HTML Mau

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Layout Example</title>
    <link rel="stylesheet" href="style.css">
  </head>
  <body>
    <header>
      <h1>My Website</h1>
      <nav>
        <a href="#">Home</a>
        <a href="#">About</a>
        <a href="#">Contact</a>
      </nav>
    </header>

    <main>
      <section class="hero">
        <h2>Welcome</h2>
        <p>This is a hero section.</p>
      </section>

      <section class="card-board">
        <article class="card">Card 1</article>
        <article class="card">Card 2</article>
        <article class="card">Card 3</article>
      </section>
    </main>

    <footer>
      <p>Copyright 2026</p>
    </footer>
  </body>
</html>
```

## 14. Vi Du CSS Mau

```css
body {
  margin: 0;
  font-family: Arial, sans-serif;
}

header {
  padding: 20px;
  background: #222;
  color: white;
}

nav {
  display: flex;
  gap: 16px;
}

main {
  padding: 24px;
}

.card-board {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
}

.card {
  background: #f4f4f4;
  padding: 20px;
  border-radius: 12px;
}

footer {
  padding: 16px;
  background: #222;
  color: white;
}
```

## 15. Cach Tu Hoc Tiep

Thu tu hoc nen nhu sau:

1. Hoc semantic HTML
2. Hoc box model
3. Hoc `display: block`, `inline`, `inline-block`
4. Hoc `flex`
5. Hoc `grid`
6. Hoc responsive voi media query

## 16. Nho Nhanh

Cong thuc nho:

- Cau truc trang = HTML
- Cach sap xep = CSS
- Hop trong hop = layout
- Khoang cach trong = padding
- Khoang cach ngoai = margin
- Xep 1 chieu = flex
- Xep 2 chieu = grid

Neu ban doc tai lieu nay va nhin lai file `cards/index.html`, `cards/cards.css`, ban se thay:

- `section#card-board` la vung chua cards
- `#card-board` la container layout
- `#card-board img` la cac item ben trong layout
- `display: flex` giup xep card theo hang
- `gap` tao khoang cach giua card
- `padding` tao khoang tho ben trong container
