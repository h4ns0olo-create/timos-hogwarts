// Configuración de los TIMOs. Todas las horas son "hora del castillo" (Perú/Colombia, UTC-5, sin horario de verano).

export const CASTLE_TZ = 'America/Lima';
export const CASTLE_OFFSET = '-05:00';

export const DURACION_MIN = 30;                       // duración de cada examen
export const LIMITE_PREGUNTAS = '2027-01-10T23:59';   // hasta cuándo pueden editar las preguntas del TIMO
export const SUPLETORIO_DIAS = 7;                     // el supletorio es una semana después, mismo día y hora
export const LIMITE_SUPLETORIO = '2027-01-17T23:59';  // hasta cuándo pueden editar las preguntas del supletorio
export const CORRECCION_HASTA = '2027-01-24T23:59';   // plazo único para corregir (TIMOs y supletorios)
export const CARTA_RELEASE = '2027-01-25T15:00';      // cuándo se puede consultar la carta

export const CASAS = ['Gryffindor', 'Hufflepuff', 'Ravenclaw', 'Slytherin'];

export const PREGUNTAS_POR_EXAMEN = 10;
export const PUNTOS_POR_PREGUNTA = 6;
export const PAUTA = [
  { key: 'comp', label: 'Entiende la situación', max: 10 },
  { key: 'uso', label: 'Usa lo enseñado en clase', max: 15 },
  { key: 'crea', label: 'Creatividad', max: 15 },
];

export const SUBJECTS = [
  { id: 'historia', nombre: 'Historia de la Magia', profesor: 'Regulus Black', inicio: '2027-01-11T14:00', icono: 'scroll' },
  { id: 'alquimia', nombre: 'Alquimia', profesor: 'Illaryon Abraxas', inicio: '2027-01-11T15:00', icono: 'flask' },
  { id: 'duelo', nombre: 'Duelo', profesor: 'Julien Spencer', inicio: '2027-01-11T16:00', icono: 'wand' },
  { id: 'encantamientos', nombre: 'Encantamientos', profesor: 'Regulus Black', inicio: '2027-01-12T14:00', icono: 'sparkle' },
  { id: 'muggles', nombre: 'Estudios Muggles', profesor: 'Mason Stein', inicio: '2027-01-12T15:00', icono: 'duck' },
  { id: 'transformaciones', nombre: 'Transformaciones', profesor: 'Rhea Nott', inicio: '2027-01-12T16:00', icono: 'cat' },
  { id: 'dcao', nombre: 'Defensa contra las Artes Oscuras', profesor: 'Alessio Black', inicio: '2027-01-13T14:00', icono: 'shield' },
  { id: 'aparicion', nombre: 'Aparición', profesor: 'Massimo Gaunt', inicio: '2027-01-13T15:00', icono: 'swirl' },
  { id: 'herbologia', nombre: 'Herbología', profesor: 'Casper Wait', inicio: '2027-01-13T16:00', icono: 'leaf' },
  { id: 'astronomia', nombre: 'Astronomía', profesor: 'Cedric Diggory', inicio: '2027-01-14T13:00', icono: 'star' },
  { id: 'vuelo', nombre: 'Vuelo', profesor: 'Miguel Mora', inicio: '2027-01-14T14:00', icono: 'broom' },
  { id: 'adivinacion', nombre: 'Adivinación', profesor: 'Feniechie Grape', inicio: '2027-01-14T16:00', icono: 'eye' },
  { id: 'pociones', nombre: 'Pociones', profesor: 'Noah Berkshire', inicio: '2027-01-15T14:00', icono: 'cauldron' },
  { id: 'criaturas', nombre: 'Cuidado de Criaturas Mágicas', profesor: 'Ashley Grindelwald', inicio: '2027-01-15T16:00', icono: 'paw' },
];

export function castleToMs(s) {
  return Date.parse(s + ':00' + CASTLE_OFFSET);
}

export function subjectById(id) {
  return SUBJECTS.find((s) => s.id === id) || null;
}
