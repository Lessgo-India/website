import test from 'node:test';
import assert from 'node:assert/strict';
import {
  instagramHref,
  isVenueHandle,
  mapsHref,
  telHref,
  venueDescription,
  venueJsonLd,
  websiteHref,
  websiteLabel,
  whatsappHref,
} from './venuePages.ts';

const hours = (open, close) => [{ open, close }];
const page = {
  partnerId: 'ptr_brew_bros',
  handle: 'brewbros',
  brandName: 'Brew Bros Café',
  logoEmoji: '☕',
  brandColor: '#8D5524',
  venueType: 'cafe',
  venueTypeLabel: 'Café',
  tagline: 'Single-origin coffee & big tables for groups',
  about: 'Bengaluru’s favourite neighbourhood café.',
  coverUrl: 'https://cdn.example/cover.jpg',
  galleryUrls: [],
  brochures: [],
  workingHours: { mon: hours('08:00', '23:00'), tue: [], wed: [], thu: [], fri: hours('18:00', '02:00'), sat: hours('00:00', '24:00'), sun: [] },
  hoursNote: '',
  regions: [{ districtId: 'KA-bengaluru-urban', name: 'Bengaluru Urban', stateCode: 'KA', outlets: 1 }],
  contacts: { phone: '8041234567', whatsapp: '9845012345', instagram: 'brewbros.cafe', website: 'https://brewbros.example' },
  amenities: [],
  priceLevel: 2,
  outlets: [
    {
      outletId: 'out_brb_hsr',
      name: 'Brew Bros – HSR Layout',
      address: '27th Main, HSR Layout, Bengaluru',
      districtId: 'KA-bengaluru-urban',
      coordinates: [12.9116, 77.6474],
      bookable: true,
    },
  ],
  offers: [],
};

test('accepts only partner handles as the offers service issues them', () => {
  for (const handle of ['brewbros', 'slice', 'abc', 'a234567890123456']) assert.equal(isVenueHandle(handle), true, handle);
  for (const handle of ['ab', 'Brewbros', '1brew', 'brew-bros', 'brew.bros', 'a2345678901234567', '', '../admin']) {
    assert.equal(isVenueHandle(handle), false, handle);
  }
});

test('builds contact links that open the right app', () => {
  assert.equal(telHref('8041234567'), 'tel:+918041234567');
  assert.equal(telHref('080 4123 4567'), 'tel:+918041234567');
  assert.equal(telHref('919845012345'), 'tel:+919845012345');
  assert.equal(whatsappHref('9845012345'), 'https://wa.me/919845012345');
  assert.equal(instagramHref('brewbros.cafe'), 'https://www.instagram.com/brewbros.cafe/');
  assert.equal(instagramHref('@brewbros.cafe'), 'https://www.instagram.com/brewbros.cafe/');
  assert.equal(instagramHref('brew bros'), null);
  assert.equal(instagramHref('https://instagram.com/x'), null);
  assert.equal(websiteHref('https://brewbros.example/menu'), 'https://brewbros.example/menu');
  assert.equal(websiteHref('javascript:alert(1)'), null);
  assert.equal(websiteHref('brewbros.example'), null);
  assert.equal(websiteLabel('https://www.brewbros.example/menu'), 'brewbros.example');
  assert.equal(mapsHref([12.9116, 77.6474]), 'https://www.google.com/maps/search/?api=1&query=12.9116,77.6474');
});

test('describes the page from its tagline, else its about text', () => {
  assert.equal(venueDescription(page), 'Brew Bros Café — Single-origin coffee & big tables for groups');
  assert.equal(venueDescription({ ...page, tagline: '' }), 'Brew Bros Café — Bengaluru’s favourite neighbourhood café.');
  assert.equal(venueDescription({ ...page, tagline: '', about: '' }), 'Brew Bros Café — Café on Lessgo');
  const long = venueDescription({ ...page, tagline: 'x'.repeat(300) });
  assert.equal(long.length, 160);
  assert.ok(long.endsWith('…'));
});

test('describes each outlet as a local business with hours, address and phone', () => {
  const data = venueJsonLd(page, 'https://www.lessgo.in/venues/brewbros');
  assert.equal(data['@context'], 'https://schema.org');
  const [outlet] = data['@graph'];
  assert.equal(outlet['@type'], 'CafeOrCoffeeShop');
  assert.equal(outlet.name, 'Brew Bros – HSR Layout');
  assert.deepEqual(outlet.address, {
    '@type': 'PostalAddress',
    streetAddress: '27th Main, HSR Layout, Bengaluru',
    addressLocality: 'Bengaluru Urban',
    addressRegion: 'KA',
    addressCountry: 'IN',
  });
  assert.deepEqual(outlet.geo, { '@type': 'GeoCoordinates', latitude: 12.9116, longitude: 77.6474 });
  assert.equal(outlet.telephone, '+918041234567');
  assert.equal(outlet.priceRange, '₹₹');
  assert.deepEqual(outlet.sameAs, ['https://brewbros.example/', 'https://www.instagram.com/brewbros.cafe/']);
  assert.deepEqual(
    outlet.openingHoursSpecification.map((spec) => [spec.dayOfWeek.replace('https://schema.org/', ''), spec.opens, spec.closes]),
    [
      ['Monday', '08:00', '23:00'],
      ['Friday', '18:00', '02:00'],
      ['Saturday', '00:00', '23:59'],
    ],
  );

  const online = venueJsonLd({ ...page, outlets: [], venueType: 'other' }, 'https://www.lessgo.in/venues/brewbros');
  assert.equal(online['@type'], 'Organization');
  assert.equal(online.name, 'Brew Bros Café');
  assert.equal(online['@graph'], undefined);
  assert.equal(venueJsonLd({ ...page, venueType: 'coworking' }, 'x')['@graph'][0]['@type'], 'LocalBusiness');
});
