/* Alert notifications (alerts.js): the title and body of each notification. English text. Keys start with al_.
 * They sit beside the Heads-up card's own sentences (gl_ keys in glance.en.js), which the body text reuses, so a
 * notification and the card it points to say the same thing. The Worker imports both files to build pushes.
 * Keep the key set identical to alerts.ms.js (tests check). */
export default {
  al_t_flood: "Flood alert: {place}",
  al_flood_so: "Do not cross floodwater.",
  al_t_storm: "Thunderstorm alert: {place}",
  al_t_rain: "Rain alert: {place}",
  al_t_warning: "{title}: {place}",
  al_b_warning: "Official MetMalaysia warning, until {until}. {so}",
  al_t_generic: "Heads-up alert: {place}",
  al_open: "Open the Heads-up card for details.",
  al_t_welcome: "Alerts are on for {place}",
  al_b_welcome: "You will get an alert when a thunderstorm, a flood or an official MetMalaysia warning affects {place}. Each one says what it is about.",
  al_t_test: "RakyatLens test alert",
  al_b_test: "This is a test. A real alert looks like this and names what is happening in {place}. Open the Heads-up card for details.",
  al_place_none: "your state",
};
