import pg from 'pg'
const { Pool } = pg

const pool = new Pool({
  connectionString: process.env.POSTGRES_URI,
})

export const query = (text, params) => pool.query(text, params)
export default pool
