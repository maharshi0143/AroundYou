import * as categoryService from '../services/category.service.js'

export async function list(req, res) {
  const result = await categoryService.listCategories()
  res.json({ success: true, data: result })
}
