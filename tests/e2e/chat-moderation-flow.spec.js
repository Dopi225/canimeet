import { test, expect } from '@playwright/test'

test.describe('Chat Moderation Flow', () => {
  test('warn client puis envoi confirme', async ({ page }) => {
    await page.goto('/login')
    await page.fill('input[name="email"]', 'test@example.com')
    await page.fill('input[name="password"]', 'password123')
    await page.click('button[type="submit"]')

    await page.goto('/chat/1?type=match')
    await page.fill('textarea, input[type="text"]', 'toi t es un connard')

    page.on('dialog', async (dialog) => {
      await dialog.accept()
    })

    await page.click('button[type="submit"]')
    await expect(page.locator('text=Message envoye avec avertissement de moderation')).toBeVisible()
  })

  test('blocage serveur affiche une raison claire', async ({ page }) => {
    await page.goto('/chat/1?type=match')
    await page.fill('textarea, input[type="text"]', 'je vais te tuer')
    await page.click('button[type="submit"]')

    await expect(page.locator('text=Message bloque par moderation')).toBeVisible()
  })
})
