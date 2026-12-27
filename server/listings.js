export async function insertListing(db, { userId, categoryId, subcategoryId, title, description,
  price, currency, city, phone, images, attributes, status = 'active' }) {
  const { rows } = await db.query(`INSERT INTO listings
    (user_id,category_id,subcategory_id,title,description,price,currency,city,phone,images,attributes,status)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
  [userId, categoryId, subcategoryId, title, description, price, currency, city, phone,
    JSON.stringify(images), JSON.stringify(attributes), status]);
  return rows[0].id;
}
