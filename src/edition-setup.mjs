// An edition may supply starter roles and pinned mission rooms for a brand-new profile only.
export async function applyEdition(service, edition) {
  if (!Array.isArray(edition?.starterBots) || !edition.starterBots.length || service.state.editionSetup) return;
  const empty = service.state.bots.length === 1 && service.state.conversations.every(c => c.messages.length === 0);
  if (empty) {
    if (typeof edition.defaultBaseUrl === 'string' && edition.defaultBaseUrl.trim()) {
      service.state.settings.baseUrl = edition.defaultBaseUrl.trim();
    }
    for (const [index, template] of edition.starterBots.entries()) {
      if (index === 0) await service.updateBot({ id: service.state.bots[0].id, ...template, promptMode: 'manual' });
      else await service.createBot({ ...template, promptMode: 'manual' });
    }
    if (Array.isArray(edition.starterRooms)) {
      for (const room of edition.starterRooms) {
        if (!room || !Array.isArray(room.bots) || !room.bots.length) continue;
        const botIds = [...new Set(room.bots.map(name => service.state.bots.find(b => b.name === name)?.id).filter(Boolean))];
        if (!botIds.length) continue;
        const created = await service.createThread({ botIds, title: room.title || '' });
        if (room.pinned && botIds.length > 1) {
          await service.pinThread({ conversationId: created.activeConversationId, pinned: true });
        }
      }
    }
    await service.selectBot({ id: service.state.bots[0].id });
  }
  service.state.editionSetup = true;
  await service._changed();
}
