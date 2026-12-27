GAME_DATA.dayOpenings = {
  2: function (state) {
    const lines = [
      { speaker: "varga", mood: "neutral", text: "Второй день. Вчера вы ставили печати. Сегодня часть из них уже сработала. Не пугайтесь: это не ошибки, это последствия." }
    ];
    if (state.flags.asyaMinutesSaved) {
      lines.push({ speaker: "fedya", mood: "worried", text: "Варвара Петровна сказала, тридцать первого мы уйдём на шесть минут позже. Из-за резерва. — Пауза. — Я не против, мне некуда спешить. Но я тут подумал: а вдруг кому-то есть куда." });
    } else if (state.flags.minutesRecounted) {
      lines.push({ speaker: "varga", mood: "strict", text: "Ася принесла новое заявление. Тринадцать минут, ваша пометка. Злилась, но принесла. — Пауза. — Люди возвращаются не за бумагами." });
    } else if (state.flags.minutesFund) {
      lines.push({ speaker: "nina", mood: "wry", text: "Из фонда кто-то взял три минуты. Не спрашивайте кто: фонд не подписывают. Остальные лежат." });
    } else if (state.flags.asyaMinutesRefused) {
      lines.push({ speaker: "varga", mood: "tired", text: "Ася звонила утром. Просила не искать её минуты. Я не искала. — Она кладёт трубку на место. — Говорила очень вежливо. Это хуже, чем если бы кричала." });
    }
    if (state.flags.letterIdentified) {
      lines.push({ speaker: "nina", mood: "tired", text: "Карточку я переписала. Получатель установлен. Мне это не нравится. Но так честнее." });
    } else if (state.flags.letterArchived) {
      lines.push({ speaker: "nina", mood: "tired", text: "Письмо из полки девять. Там же. Я проверила дважды, хотя не должна была." });
    }
    if (state.flags.snowmanDayOff || state.flags.snowmanRemote || state.flags.snowmanSeasonal) {
      lines.push({ speaker: "fedya", mood: "worried", text: "Снеговик спрашивал, вернутся ли дети после каникул. Я сказал, что вернутся. Надеюсь, не соврал." });
    }
    lines.push({ speaker: "varga", mood: "strict", text: "Сегодня будут несоответствия. Не спешите их исправлять: сначала поймите, кто их создал. Приступайте." });
    return lines;
  },
  3: function (state) {
    const lines = [];
    if (state.flags.orderChallenged || state.flags.orderRegistered) {
      lines.push({ speaker: "varga", mood: "tired", text: "Меня вызывали наверх. Спрашивали, кто разрешил принять обращение после распоряжения. Я сказала: я разрешила." });
      lines.push({ speaker: "varga", mood: "tired", text: "В вашем деле появилась служебная запись. В моём — тоже. Не благодарите. Я не уверена, что поступила правильно." });
    } else if (state.flags.orderComplied) {
      lines.push({ speaker: "varga", mood: "tired", text: "Мне сказали, что отдел закрылся чисто. Мне это не понравилось. Делать вид, что понравилось, я не буду." });
    } else if (state.flags.orderLoophole) {
      lines.push({ speaker: "varga", mood: "tired", text: "Служебную необходимость внесли в план следующего года. Я подписала. Теперь это каждый год. — Пауза. — Я не жалуюсь, я предупреждаю." });
    } else {
      lines.push({ speaker: "varga", mood: "tired", text: "Меня вызывали наверх. Разговор был короткий. — Пауза. — Я вернулась. Этого достаточно." });
    }
    if (state.flags.asyaMinutesRefused || state.flags.orderComplied) {
      lines.push({ speaker: "varga", mood: "warm", text: "Вчера я сказала, что вы поступили по форме. Сказала раньше, чем подумала. Со мной бывает, хоть и редко. Я поспешила." });
    }
    lines.push({ speaker: "varga", mood: "warm", text: "Последняя смена. К вечеру отдел закроется. Постарайтесь не оставить незавершённым то, что вам дорого." });
    if (state.secrets.length >= 3) {
      lines.push({ speaker: "nina", mood: "wry", text: "Вы нашли почти все записки на полях. Последнюю я оставила не на бумаге: вы и так читаете между строк." });
    }
    lines.push({ speaker: "fedya", mood: "embarrassed", text: "Кстати. Посылка на ваше имя. Я её не открывал. — Пауза. — Очень хотел, но не открывал." });
    return lines;
  }
};

GAME_DATA.dayEnd = {
  1: function (state) {
    const lines = [
      { speaker: "varga", mood: "tired", text: "Первый день закончен. Сядьте. Не на край стула, он и так устал." }
    ];
    if (state.flags.asyaMinutesSaved) {
      lines.push({ speaker: "varga", mood: "neutral", text: "Личный зачёт покрыт из резерва. Значит, тридцать первого все уйдём на шесть минут позже. Я не возражаю. Федя возражает." });
    } else if (state.flags.minutesRecounted) {
      lines.push({ speaker: "varga", mood: "warm", text: "Тринадцать минут вместо шести. Люди редко возвращают заявление, чтобы получить меньше. — Пауза. — В отчёте напишу «уточнил данные». Это почти комплимент." });
    } else if (state.flags.minutesFund) {
      lines.push({ speaker: "varga", mood: "tired", text: "Минуты ушли в фонд. Отчёт придётся писать в двух графах. Мне это, вопреки всему, нравится меньше, чем я ожидала." });
    } else {
      lines.push({ speaker: "varga", mood: "strict", text: "Вы списали минуты Аси. По форме безупречно. Форма умеет быть безупречной, когда людям холодно." });
    }
    if (state.flags.snowmanRefused) {
      lines.push({ speaker: "varga", mood: "tired", text: "Снеговик стоял до полуночи. Не из упрямства. Без разрешения он уходить не умеет. Это не упрёк, это сведения." });
    } else if (state.flags.snowmanSeasonal) {
      lines.push({ speaker: "varga", mood: "warm", text: "В деле снеговика впервые появилось слово «весной». Дворник приходил смотреть. Сказал, что покажет детям." });
    } else {
      lines.push({ speaker: "varga", mood: "warm", text: "Снеговик передал через Федю ведро. В нём печенье. Я проверила: печенье, не взятка." });
    }
    if (state.flags.letterArchived) {
      lines.push({ speaker: "varga", mood: "tired", text: "Письмо ушло в архив. Так предписывает регламент. Иногда я ненавижу регламент больше, чем чужие ошибки. Не записывайте это." });
    } else if (state.flags.letterIdentified) {
      lines.push({ speaker: "varga", mood: "neutral", text: "Получателя установили по бумаге, а не по догадке. — Пауза. — Завтра она вернётся. Она всегда возвращается, когда срок подходит." });
    } else {
      lines.push({ speaker: "varga", mood: "neutral", text: "Письмо осталось у нас. За девять лет я видела, как адреса находились. Правда, обычно их приносили люди." });
    }
    lines.push({ speaker: "varga", mood: "warm", text: "Завтра будут несоответствия. Постарайтесь не соответствовать им слишком быстро. Приятного вечера." });
    return lines;
  },
  2: function (state) {
    const lines = [
      { speaker: "varga", mood: "neutral", text: "Второй день закончен. Вы видели, как правила расходятся с людьми. Это обычное дело. Не всегда его нужно ремонтировать." }
    ];
    if (state.flags.orderChallenged) {
      lines.push({ speaker: "varga", mood: "tired", text: "Завтра меня вызовут наверх. Из-за распоряжения. — Пауза. — Это не ваша вина. Я так себе говорю." });
    } else if (state.flags.orderLoophole) {
      lines.push({ speaker: "varga", mood: "tired", text: "Служебная необходимость проведена. Ася ушла довольная. В следующем году мы обязаны повторить. Оба факта верны одновременно." });
    } else if (state.flags.orderRegistered) {
      lines.push({ speaker: "varga", mood: "warm", text: "Мы ждали подтверждения до девяти. Не пришло. Значит, ждём утром. — Пауза. — Спасибо, что остались." });
    } else {
      lines.push({ speaker: "varga", mood: "tired", text: "Вы исполнили распоряжение. Отдел закрылся в восемнадцать ноль-ноль. Ася простояла в коридоре ещё сорок минут. Потом ушла." });
    }
    if (state.flags.fedyaCancelled) {
      lines.push({ speaker: "fedya", mood: "serious", text: "У меня теперь одно обещание. После полуночи. — Он трогает карман. — Я весь день думал, что скажу. Ничего не придумал." });
    } else if (state.flags.fedyaBoth) {
      lines.push({ speaker: "fedya", mood: "serious", text: "Я сегодня позвоню. Дважды. — Пауза. — Просто говорю вслух, чтобы вы слышали. Так надёжнее." });
    } else if (state.flags.fedyaSplit) {
      lines.push({ speaker: "fedya", mood: "happy", text: "Сначала коротко: «как ты». Потом всё остальное. — Он кивает. — Я записал на ладони, чтобы не перепутать." });
    } else if (state.flags.fedyaUnited) {
      lines.push({ speaker: "fedya", mood: "happy", text: "Двадцать три пятьдесят девять. Я поставил будильник. — Пауза. — И второй будильник. На всякий случай." });
    }
    if (state.flags.asyaAppealAccepted) {
      lines.push({ speaker: "nina", mood: "warm", text: "Заявление её бабушки я зарегистрировала отдельной карточкой. Книга тяжёлая. Ася несла её в сумке весь день." });
    } else if (state.flags.orderComplied) {
      lines.push({ speaker: "nina", mood: "tired", text: "Заявление легло в архив, в коробку с чужими незаконченными. Книга осталась у Аси. Так тоже бывает." });
    }
    lines.push({ speaker: "varga", mood: "warm", text: "Завтра последняя смена. В отделе станет тише и теплее. Не пугайтесь: это не поломка." });
    return lines;
  },
  3: function (state) {
    const lines = [
      { speaker: "varga", mood: "warm", text: "Ваша стажировка окончена. Не вставайте так резко: печать уже стоит, но время ещё идёт." }
    ];
    if (state.flags.fedyaUnited) {
      lines.push({ speaker: "fedya", mood: "happy", text: "Я позвонил в двадцать три пятьдесят девять. Она сказала: «Ты не забыл». Я сказал: «Не забыл». — Пауза. — Всё. Больше ничего не сказал. Хватило." });
    } else if (state.flags.fedyaBoth) {
      lines.push({ speaker: "fedya", mood: "serious", text: "Два раза. Первый — как она. Второй — что люблю. — Он смотрит в сторону. — Второй был короткий. Она плакала. Я тоже, но в трубку не слышно." });
    } else if (state.flags.fedyaCancelled) {
      lines.push({ speaker: "fedya", mood: "serious", text: "Позвонил в первую минуту нового года. Без бланка. Она уже спала, но взяла. — Пауза. — Я сказал, что люблю. Она сказала: «Иди спать». Это по-нашему." });
    } else if (state.flags.fedyaSplit) {
      lines.push({ speaker: "fedya", mood: "happy", text: "Позвонил до полуночи. Спросил, как она. — Он выдыхает. — А потом мы говорили двадцать минут. Я не заметил, как начался год." });
    }
    if (state.flags.asyaLetterTaken || state.flags.letterReadEarly || state.flags.letterOnTime || state.flags.asyaChoiceRespected) {
      lines.push({ speaker: "varga", mood: "warm", text: "Ася в коридоре. Не ушла. Сказала, что подождёт до полуночи, если это не против правил." });
    } else if (state.flags.letterArchivedByRequest) {
      lines.push({ speaker: "varga", mood: "neutral", text: "Ася уехала утренним автобусом. Просила ничего не передавать. Я ничего и не передаю." });
    } else {
      lines.push({ speaker: "fedya", mood: "worried", text: "Ася не пришла. — Пауза. — Ну, то есть она приезжала утром, узнала, что отдел закрыт, и уехала. Я её не видел. Мне передали." });
    }
    lines.push({ speaker: "nina", mood: "wry", text: "В вашем деле теперь нет ошибки. Зато есть записка на полях, которую вы, надеюсь, ещё найдёте." });
    lines.push({ speaker: "varga", mood: "warm", text: "Идите. Вас ждут в комнате с печью. Это не служебная формулировка. Впервые за день — личная." });
    return lines;
  }
};

GAME_DATA.finaleIntro = [
  "Рабочие лампы гаснут одна за другой. Часы на стене делают шаг, который им давно запрещали.",
  "Коридор становится короче. В конце — дверь, которой не было на плане.",
  "Из-за двери слышно, как потрескивают дрова."
];
