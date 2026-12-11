// Calculates age from a date of birth (YYYY-MM-DD) in UTC.
export function calculateAge(dateOfBirth) {
  const birth = new Date(`${dateOfBirth}T00:00:00Z`)
  const now = new Date()

  let age = now.getUTCFullYear() - birth.getUTCFullYear()
  const monthDifference = now.getUTCMonth() - birth.getUTCMonth()

  // The birthday has not happened yet this year.
  if (monthDifference < 0 || (monthDifference === 0 && now.getUTCDate() < birth.getUTCDate())) {
    age -= 1
  }

  return age
}

export function isAtLeast18(dateOfBirth) {
  return calculateAge(dateOfBirth) >= 18
}
