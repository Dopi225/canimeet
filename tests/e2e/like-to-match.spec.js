import { test, expect } from '@playwright/test';

test.describe('Matching Flow E2E', () => {
  test('Like to Match flow', async ({ page }) => {
    // 1. Login
    await page.goto('/login');
    await page.fill('input[name="email"]', 'test@example.com');
    await page.fill('input[name="password"]', 'password123');
    await page.click('button[type="submit"]');
    
    // Attendre la redirection
    await page.waitForURL('/matching');
    
    // 2. Vérifier qu'il y a des profils
    const profileCard = page.locator('.matching-profile-card').first();
    await expect(profileCard).toBeVisible();
    
    // 3. Liker un profil
    const likeButton = page.locator('.btn-like').first();
    await likeButton.click();
    
    // 4. Vérifier le passage au profil suivant (instantané)
    await expect(profileCard).not.toHaveText(await profileCard.textContent());
    
    // 5. Vérifier qu'un match est créé si mutuel
    // (nécessite setup de données de test)
    
    // 6. Vérifier la navigation vers chat si match
    // await page.waitForURL('/chat/*');
  });
  
  test('Prefetch deck N+M', async ({ page }) => {
    await page.goto('/matching');
    
    // Vérifier que les profils sont pré-chargés
    const profiles = page.locator('.matching-profile-card');
    await expect(profiles).toHaveCount(20); // limit + buffer
    
    // Liker plusieurs profils rapidement
    for (let i = 0; i < 5; i++) {
      await page.locator('.btn-like').first().click();
      await page.waitForTimeout(100); // Attendre transition
    }
    
    // Vérifier qu'il y a encore des profils (buffer)
    await expect(profiles.first()).toBeVisible();
  });
});

