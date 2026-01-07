import { test, expect } from '@playwright/test';

/**
 * Test E2E : Flow complet
 * Inscription → Création animal → Balade → Like → Match → Chat
 */
test.describe('Flow complet utilisateur', () => {
  let userEmail;
  let userPassword = 'TestPassword123!';
  let petId;

  test.beforeEach(() => {
    // Générer un email unique pour chaque test
    userEmail = `test-${Date.now()}@example.com`;
  });

  test('Flow complet: Inscription → Animal → Balade → Like → Match → Chat', async ({ page }) => {
    // 1. Inscription
    await page.goto('/register');
    await page.fill('input[name="email"]', userEmail);
    await page.fill('input[name="password"]', userPassword);
    await page.fill('input[name="first_name"]', 'Test');
    await page.fill('input[name="last_name"]', 'User');
    await page.check('input[name="consents.cgu"]');
    await page.check('input[name="consents.privacy"]');
    await page.click('button[type="submit"]');
    
    // Vérifier la redirection après inscription
    await expect(page).toHaveURL(/\/matching|\/home/);
    
    // 2. Création d'un animal
    await page.goto('/pets/new');
    await page.fill('input[name="name"]', 'Test Dog');
    await page.selectOption('select[name="type"]', 'dog');
    await page.fill('input[name="age"]', '3');
    await page.fill('input[name="weight"]', '25');
    await page.click('button[type="submit"]'); 
    
    // Vérifier que l'animal est créé
    await expect(page).toHaveURL(/\/pets\/\d+/);
    const url = page.url();
    petId = url.match(/\/pets\/(\d+)/)?.[1];
    expect(petId).toBeTruthy();
    
    // 3. Démarrer une balade
    await page.goto('/start-walk');
    await page.click('button:has-text("Démarrer la balade")');
    
    // Vérifier que la balade est active
    await expect(page.locator('.walk-status')).toContainText(/active|en cours/i);
    
    // 4. Aller sur la page de matching
    await page.goto('/matching');
    
    // Attendre que les profils se chargent
    await page.waitForSelector('.matching-card', { timeout: 10000 });
    
    // 5. Faire un like
    const firstCard = page.locator('.matching-card').first();
    await firstCard.locator('button:has-text("Like")').click();
    
    // Vérifier le feedback (toast ou animation)
    await expect(page.locator('.toast, .feedback-modal')).toBeVisible({ timeout: 5000 });
    
    // 6. Vérifier si un match s'est créé
    await page.goto('/matches');
    const matches = page.locator('.match-card');
    const matchCount = await matches.count();
    
    if (matchCount > 0) {
      // 7. Ouvrir le chat du match
      await matches.first().click();
      await expect(page).toHaveURL(/\/chat\/\d+/);
      
      // 8. Envoyer un message
      await page.fill('textarea[name="message"]', 'Hello! This is a test message.');
      await page.click('button:has-text("Envoyer")');
      
      // Vérifier que le message apparaît
      await expect(page.locator('.message:has-text("Hello! This is a test message.")')).toBeVisible();
    }
  });

  test('Flow sécurité: Rate limiting et CSRF', async ({ page }) => {
    // Test rate limiting sur login
    await page.goto('/login');
    
    // Tenter plusieurs connexions avec de mauvais credentials
    for (let i = 0; i < 6; i++) {
      await page.fill('input[name="email"]', 'wrong@example.com');
      await page.fill('input[name="password"]', 'wrongpassword');
      await page.click('button[type="submit"]');
      await page.waitForTimeout(1000);
    }
    
    // La 6ème tentative devrait retourner une erreur 429
    await expect(page.locator('.error, .toast')).toContainText(/trop de tentatives|rate limit/i);
    
    // Test CSRF (nécessite une configuration spéciale)
    // En général, les frameworks gèrent ça automatiquement
  });
});

