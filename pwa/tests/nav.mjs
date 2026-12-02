const TABS = {
  '中央书厅': '写作',
  '写作间': '写作',
  '设定档案馆': '设定',
  '关系会客厅': '关系',
  '编年长廊': '编年',
};

export async function goLobby(page) {
  await page.getByRole('button', { name: '写作', exact: true }).click();
}

export async function openRoom(page, roomName) {
  const tab = TABS[roomName] || roomName;
  await page.getByRole('button', { name: tab, exact: true }).click();
}

export async function openMore(page) {
  if (!(await page.locator('#appbar-menu').count())) {
    await page.getByRole('button', { name: '更多操作' }).click();
  }
  await page.locator('#appbar-menu').waitFor();
}

export async function openSettings(page) {
  if (await page.locator('#side-nav').isVisible()) {
    await page.locator('#side-nav').getByRole('button', { name: '设置', exact: true }).click();
    return;
  }
  await openMore(page);
  await page.getByRole('menuitem', { name: /设置/ }).click();
}

export async function openTrash(page) {
  if (await page.locator('#side-nav').isVisible()) {
    await page.locator('#side-nav').getByRole('button', { name: '回收站', exact: true }).click();
    return;
  }
  await openMore(page);
  await page.getByRole('menuitem', { name: /回收站/ }).click();
}
