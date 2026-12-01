export async function goLobby(page) {
  await page.getByRole('button', { name: '大厅', exact: true }).click();
}

export async function openRoom(page, roomName) {
  await goLobby(page);
  await page.getByRole('button', { name: new RegExp(roomName) }).click();
}
