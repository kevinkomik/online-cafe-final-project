export interface SiteInfo {
  name: string
  nameShort: string
  tagline: string
  description: string
  address: string
  addressNote: string
  phone: string
  phoneHref: string
  hours: string
  kitchenUntil: string
  deliveryPrice: number
}

/**
 * Единый источник данных о кафе.
 * Меняйте название, адрес и телефон только здесь.
 */
export const SITE: SiteInfo = {
  name: 'КафеОнлайн',
  nameShort: 'КафеОнлайн',
  tagline: 'Кофе, еда и немного тепла.',
  description: 'Маленькое кафе с большой душой в самом центре города.',
  address: 'ул. Каменская, 52/1',
  addressNote: 'вход со двора, первый этаж',
  phone: '+7 (913) 704-84-26',
  phoneHref: '+79137048426',
  hours: '08:00–23:00',
  kitchenUntil: 'до 22:30',
  deliveryPrice: 199,
}

export const SITE_TITLE = `${SITE.name} — кофе, еда и немного тепла`

export const PICKUP_LABEL = `Самовывоз: ${SITE.address}`
