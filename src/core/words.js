// Язык главной — язык устройства: русский или английский.
//
// Остальные экраны пока написаны вперемешку; переводить их — отдельная работа, и
// начинать её стоит с того экрана, который видят первым.

const WORDS = {
  ru: {
    reach: 'Дотянись\nдо трубы',
    reachHow: 'Перетащи красный шар к трубе. Он сам сцепится с башней.',
    done: 'Достал!',
    doneNext: 'Сыграй настоящий уровень или построй свой.',
    play: 'Играть',
    resume: 'Продолжить',
    speedrun: 'На время',
    create: 'Построить',
    awards: 'Достижения',
    settings: 'Настройки',
    signIn: 'Войти',
    scene: 'Башня из шаров у трубы. Красный шар можно перетащить.',
  },
  en: {
    reach: 'Reach\nthe pipe',
    reachHow: 'Drag a red ball to the pipe. It grips the tower by itself.',
    done: 'Got there!',
    doneNext: 'Play a real level, or build your own.',
    play: 'Play',
    resume: 'Continue',
    speedrun: 'Against the clock',
    create: 'Build',
    awards: 'Achievements',
    settings: 'Settings',
    signIn: 'Sign in',
    scene: 'A tower of balls next to a pipe. The red balls can be dragged.',
  },
}

export const pickLanguage = (wanted) => (/^(ru|be|uk|kk)\b/i.test(wanted || '') ? 'ru' : 'en')

export const wordsFor = (wanted) => WORDS[pickLanguage(wanted)]
