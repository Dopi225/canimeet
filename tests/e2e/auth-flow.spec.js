import { test, expect } from '@playwright/test'

/**
 * Tests E2E : Flow complet d'authentification
 * Inscription → Login → Logout
 */
test.describe('Auth Flow', () => {
  test('Complete auth flow: register → login → logout', async ({ page }) => {
    // 1. Aller sur la page d'inscription
    await page.goto('/register')
    
    // 2. Remplir le formulaire d'inscription
    await page.fill('input[name="email"]', `test-${Date.now()}@example.com`)
    await page.fill('input[name="password"]', 'TestPassword123!')
    await page.fill('input[name="confirmPassword"]', 'TestPassword123!')
    await page.fill('input[name="username"]', `testuser${Date.now()}`)
    
    // 3. Soumettre le formulaire
    await page.click('button[type="submit"]')
    
    // 4. Vérifier la redirection vers la page d'accueil
    await expect(page).toHaveURL(/\/home|\/matching/)
    
    // 5. Se déconnecter
    await page.click('button:has-text("Déconnexion")')
    
    // 6. Vérifier la redirection vers la page de login
    await expect(page).toHaveURL(/\/login/)
  })
  
  test('Login with invalid credentials shows error', async ({ page }) => {
    await page.goto('/login')
    
    await page.fill('input[name="email"]', 'invalid@example.com')
    await page.fill('input[name="password"]', 'wrongpassword')
    await page.click('button[type="submit"]')
    
    // Vérifier que l'erreur est affichée
    await expect(page.locator('.error-message')).toBeVisible()
  }) 
})

