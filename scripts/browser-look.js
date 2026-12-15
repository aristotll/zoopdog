'use strict';

const websitePages = ['index.html', 'popupdict.html', 'pronunciation.html', 'homophones.html', 'pronguide.html'];
const paper = 'rgb(247, 239, 227)';
const card = 'rgb(255, 251, 244)';
const rootLook = (page) => page.locator('html').getAttribute('data-app-look');
async function lookLabelContrast(menu) {
  return menu.evaluate(select => {
    const label = select.closest('label');
    const style = getComputedStyle(label);
    const background = getComputedStyle(label.closest('nav')).backgroundColor;
    const luminance = (color) => {
      const channels = color.match(/[0-9]+/gu).map(value => Number(value) / 255)
        .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const values = [luminance(style.color), luminance(background)].sort((a,b) => b-a);
    return (values[0] + 0.05) / (values[1] + 0.05);
  });
}


async function checkWebsiteLooks({browser, base, check}) {
  const context = await browser.newContext({viewport: {width: 390, height: 844}});
  try {
    // The local-app styling tests do not depend on fonts, assets or services on other origins.
    await context.route('**/*', route => new URL(route.request().url()).origin === base
      ? route.continue() : route.fulfill({status: 204, body: ''}));
    const page = await context.newPage();
    await page.goto(base + '/index.html');
    const menu = page.getByRole('combobox', {name: 'Look'});
    check('fresh site defaults to Classic', await menu.inputValue() === 'classic' && await rootLook(page) === 'classic');
    const classicContrast = await lookLabelContrast(menu);
    // Exercise the real native select with keyboard, not only setter calls.
    // Type-ahead, not End: on macOS a closed native select ignores End/arrows (they open the popup there),
    // so End passed on Linux and failed every later check on a Mac (retest 2026-12-15).
    await menu.focus();
    await menu.press('R');
    check('website Look is operable by keyboard', await menu.inputValue() === 'reading-room'
      && await menu.evaluate(el => el === document.activeElement
        && getComputedStyle(el).outlineStyle !== 'none'));
    check('new Look label meets 4.5:1 contrast in both styles',
      classicContrast >= 4.5 && await lookLabelContrast(menu) >= 4.5);
    for (const name of websitePages) {
      await page.goto(base + '/' + name);
      const valid = await page.evaluate(({paper}) =>
        document.documentElement.scrollWidth <= window.innerWidth
        && getComputedStyle(document.body).backgroundColor === paper, {paper});
      check(name + ' remembers Reading Room and fits a 390px viewport', valid && await menu.inputValue() === 'reading-room');
    }
    const other = await context.newPage();
    await other.goto(base + '/index.html');
    await other.getByRole('combobox', {name: 'Look'}).selectOption('classic');
    const synced = await page.waitForFunction(() => document.documentElement.dataset.appLook === 'classic')
      .then(() => true, () => false);
    check('site tabs synchronize back to Classic', synced && await menu.inputValue() === 'classic');
    await other.evaluate(() => window.localStorage.setItem('app.look', 'unsupported'));
    await page.reload();
    check('unknown site look falls back to Classic', await menu.inputValue() === 'classic');
  } finally {
    await context.close();
  }
  const blocked = await browser.newContext();
  try {
    await blocked.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {get() { throw new DOMException('Blocked', 'SecurityError'); }});
    });
    const page = await blocked.newPage();
    await page.goto(base + '/index.html');
    const menu = page.getByRole('combobox', {name: 'Look'});
    const fallback = await menu.inputValue() === 'classic';
    await menu.selectOption('reading-room');
    check('blocked storage does not prevent a current-page switch', fallback && await rootLook(page) === 'reading-room');
  } finally {
    await blocked.close();
  }
}

async function checkWebsiteFrameLook({page, check}) {
  const frame = page.frameLocator('#zoopdog-popup');
  const html = frame.locator('html');
  const menu = page.getByRole('combobox', {name: 'Look'});
  const initial = await html.getAttribute('data-app-look', {timeout: 5000});
  await menu.selectOption('classic');
  const innerFrame = page.frames().find(candidate => candidate.url().endsWith('/zd-extension/frame.html'));
  if (innerFrame) {
    await innerFrame.waitForFunction(() => document.documentElement.dataset.appLook === 'classic', null, {timeout: 5000});
  }
  await menu.selectOption('reading-room');
  if (innerFrame) {
    await innerFrame.waitForFunction(() => document.documentElement.dataset.appLook === 'reading-room'
      && getComputedStyle(document.body).backgroundColor === 'rgb(255, 251, 244)', null, {timeout: 5000});
  }
  check('sandboxed website popup inherits and updates the look without un-sandboxing',
    initial === 'reading-room' && !!innerFrame
    && await page.locator('#zoopdog-popup').getAttribute('sandbox') === 'allow-scripts'
    && await html.getAttribute('data-app-look') === 'reading-room');
}

async function checkUserscriptLook({page, newPageUrl, script, hover, check}) {
  await page.addInitScript(() => {
    window.GM_addStyle = (css) => {
      const style = document.createElement('style');
      style.textContent = css;
      document.head.append(style);
    };
    // Simulate manager persistence, not host localStorage.
    window.GM_getValue = (key, fallback) => window.sessionStorage.getItem('gm:' + key) ?? fallback;
    window.GM_setValue = (key, value) => { window.sessionStorage.setItem('gm:' + key, value); };
  });
  const load = async () => {
    await page.goto(newPageUrl);
    await page.addScriptTag({content: script});
    await hover(page, '#fixture-vn');
    await page.locator('#zoopdog-userscript-popup').filter({hasText: /friend/}).waitFor();
  };
  const popup = page.locator('#zoopdog-userscript-popup');
  await load();
  const menu = popup.getByRole('combobox', {name: 'Look'});
  const fallback = await menu.inputValue() === 'classic';
  const hostBefore = await page.locator('body').evaluate(body => getComputedStyle(body).backgroundColor);
  await menu.selectOption('reading-room');
  check('userscript changes only its popup and not the host document', fallback
    && await popup.evaluate((el, color) => getComputedStyle(el).backgroundColor === color, card)
    && await rootLook(page) === null
    && await page.locator('body').evaluate(body => getComputedStyle(body).backgroundColor) === hostBefore
    && await page.evaluate(() => window.localStorage.getItem('app.look') === null));
  await load();
  check('userscript Look is restored from manager storage after a page load',
    await menu.inputValue() === 'reading-room' && await popup.getAttribute('data-app-look') === 'reading-room');
}

module.exports = {checkWebsiteLooks, checkWebsiteFrameLook, checkUserscriptLook};
