import { describe, it, expect } from 'vitest'
import { freshDb, one } from './helpers/db'

describe('migrations', () => {
  it('apply cleanly and seed', async () => {
    const db = await freshDb()
    expect((await one(db, 'select count(*)::int n from tag_pool')).n).toBe(500)
    expect((await one(db, 'select count(*)::int n from cylinder_types')).n).toBe(4)
    expect((await one(db, "select count(*)::int n from cylinder_types where reference_status = 'Unverified'")).n).toBe(4)
  })
})
