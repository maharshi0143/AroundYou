import * as categories from '../repositories/category.repository.js'

export async function listCategories() {
  return { categories: await categories.findAllCategories() }
}
