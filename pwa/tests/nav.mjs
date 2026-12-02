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
