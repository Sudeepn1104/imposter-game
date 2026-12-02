// Word bank. Each entry:
//   [English, Kannada, decoy English, decoy Kannada, clue English, clue Kannada]
// The decoy is a close word the imposter gets in Undercover mode.
// The clue is a short hint (one direct association, not the category) that fits both words; the imposter gets it in Classic mode.
const CATS = {
  food: { name: "Food", words: [
    ["Dosa","ದೋಸೆ","Idli","ಇಡ್ಲಿ","Chutney","ಚಟ್ನಿ"],
    ["Vada","ವಡೆ","Bonda","ಬೋಂಡಾ","Round and fried","ದುಂಡಗೆ, ಕರಿದದ್ದು"],
    ["Mysore Pak","ಮೈಸೂರು ಪಾಕ್","Jalebi","ಜಿಲೇಬಿ","Sweet shop","ಸಿಹಿ ಅಂಗಡಿ"],
    ["Biryani","ಬಿರಿಯಾನಿ","Pulao","ಪಲಾವ್","Basmati rice","ಬಾಸ್ಮತಿ ಅಕ್ಕಿ"],
    ["Mango","ಮಾವಿನಹಣ್ಣು","Jackfruit","ಹಲಸಿನಹಣ್ಣು","Yellow fruit","ಹಳದಿ ಹಣ್ಣು"],
    ["Coffee","ಕಾಫಿ","Tea","ಚಹಾ","Caffeine","ಕೆಫೀನ್"],
    ["Bisi Bele Bath","ಬಿಸಿಬೇಳೆಬಾತ್","Puliyogare","ಪುಳಿಯೊಗರೆ","Masala rice","ಮಸಾಲೆ ಅನ್ನ"],
    ["Ice cream","ಐಸ್ ಕ್ರೀಮ್","Kulfi","ಕುಲ್ಫಿ","Cold and sweet","ತಣ್ಣಗೆ, ಸಿಹಿ"],
    ["Pizza","ಪಿಜ್ಜಾ","Burger","ಬರ್ಗರ್","Cheese","ಚೀಸ್"],
    ["Coconut","ತೆಂಗಿನಕಾಯಿ","Banana","ಬಾಳೆಹಣ್ಣು","Pooja fruit","ಪೂಜೆಯ ಹಣ್ಣು"],
    ["Holige","ಹೋಳಿಗೆ","Chiroti","ಚಿರೋಟಿ","Ghee sweet","ತುಪ್ಪದ ಸಿಹಿ"],
    ["Pani Puri","ಪಾನಿಪುರಿ","Masala Puri","ಮಸಾಲಪುರಿ","Chaat","ಚಾಟ್"],
    ["Upma","ಉಪ್ಪಿಟ್ಟು","Kesari Bath","ಕೇಸರಿಬಾತ್","Rava","ರವೆ"],
    ["Curd rice","ಮೊಸರನ್ನ","Lemon rice","ಚಿತ್ರಾನ್ನ","Tiffin box","ಟಿಫಿನ್ ಡಬ್ಬಿ"],
    ["Sambar","ಸಾಂಬಾರ್","Rasam","ಸಾರು","Dal","ಬೇಳೆ"]
  ]},
  animals: { name: "Animals", words: [
    ["Elephant","ಆನೆ","Camel","ಒಂಟೆ","Heavy animal","ಭಾರೀ ಪ್ರಾಣಿ"],
    ["Tiger","ಹುಲಿ","Lion","ಸಿಂಹ","Roar","ಘರ್ಜನೆ"],
    ["Cat","ಬೆಕ್ಕು","Dog","ನಾಯಿ","Furry pet","ರೋಮದ ಸಾಕುಪ್ರಾಣಿ"],
    ["Cow","ಹಸು","Buffalo","ಎಮ್ಮೆ","Milk","ಹಾಲು"],
    ["Monkey","ಕೋತಿ","Squirrel","ಅಳಿಲು","Jumps between trees","ಮರದಿಂದ ಮರಕ್ಕೆ ಹಾರುತ್ತದೆ"],
    ["Snake","ಹಾವು","Lizard","ಹಲ್ಲಿ","Crawls","ತೆವಳುತ್ತದೆ"],
    ["Peacock","ನವಿಲು","Parrot","ಗಿಳಿ","Bright feathers","ಬಣ್ಣದ ಗರಿಗಳು"],
    ["Crow","ಕಾಗೆ","Sparrow","ಗುಬ್ಬಚ್ಚಿ","Bird near the house","ಮನೆಯ ಹತ್ತಿರದ ಹಕ್ಕಿ"],
    ["Fish","ಮೀನು","Frog","ಕಪ್ಪೆ","Pond","ಕೊಳ"],
    ["Horse","ಕುದುರೆ","Donkey","ಕತ್ತೆ","Carries goods","ಸಾಮಾನು ಹೊರುತ್ತದೆ"],
    ["Rabbit","ಮೊಲ","Deer","ಜಿಂಕೆ","Jumps fast","ವೇಗವಾಗಿ ಜಿಗಿಯುತ್ತದೆ"],
    ["Ant","ಇರುವೆ","Mosquito","ಸೊಳ್ಳೆ","Tiny bite","ಸಣ್ಣ ಕಡಿತ"],
    ["Owl","ಗೂಬೆ","Bat","ಬಾವಲಿ","Night","ರಾತ್ರಿ"],
    ["Tortoise","ಆಮೆ","Crab","ಏಡಿ","Shell","ಚಿಪ್ಪು"]
  ]},
  places: { name: "Places", words: [
    ["Mysuru Palace","ಮೈಸೂರು ಅರಮನೆ","Bengaluru Palace","ಬೆಂಗಳೂರು ಅರಮನೆ","King","ರಾಜ"],
    ["Hampi","ಹಂಪಿ","Badami","ಬಾದಾಮಿ","Old temples","ಹಳೆಯ ದೇವಾಲಯಗಳು"],
    ["Jog Falls","ಜೋಗ ಜಲಪಾತ","Abbey Falls","ಅಬ್ಬೆ ಜಲಪಾತ","Gushing water","ಧುಮ್ಮಿಕ್ಕುವ ನೀರು"],
    ["Coorg","ಕೊಡಗು","Chikkamagaluru","ಚಿಕ್ಕಮಗಳೂರು","Coffee estate","ಕಾಫಿ ತೋಟ"],
    ["Lalbagh","ಲಾಲ್‌ಬಾಗ್","Cubbon Park","ಕಬ್ಬನ್ ಪಾರ್ಕ್","Morning walk","ಬೆಳಗಿನ ವಾಕ್"],
    ["Beach","ಕಡಲತೀರ","Lake","ಕೆರೆ","Boating","ದೋಣಿ ವಿಹಾರ"],
    ["Temple","ದೇವಸ್ಥಾನ","Church","ಚರ್ಚ್","Prayer","ಪ್ರಾರ್ಥನೆ"],
    ["School","ಶಾಲೆ","College","ಕಾಲೇಜು","Exams","ಪರೀಕ್ಷೆ"],
    ["Hospital","ಆಸ್ಪತ್ರೆ","Medical shop","ಔಷಧಿ ಅಂಗಡಿ","Tablets","ಮಾತ್ರೆಗಳು"],
    ["Bus stand","ಬಸ್ ನಿಲ್ದಾಣ","Railway station","ರೈಲು ನಿಲ್ದಾಣ","Ticket counter","ಟಿಕೆಟ್ ಕೌಂಟರ್"],
    ["Market","ಮಾರುಕಟ್ಟೆ","Mall","ಮಾಲ್","Shopping bags","ಶಾಪಿಂಗ್ ಚೀಲ"],
    ["Cinema hall","ಚಿತ್ರಮಂದಿರ","Stadium","ಕ್ರೀಡಾಂಗಣ","Popcorn","ಪಾಪ್‌ಕಾರ್ನ್"],
    ["Gol Gumbaz","ಗೋಲ ಗುಮ್ಮಟ","Taj Mahal","ತಾಜ್ ಮಹಲ್","Monument","ಸ್ಮಾರಕ"]
  ]},
  home: { name: "Home things", words: [
    ["Pressure cooker","ಕುಕ್ಕರ್","Mixie","ಮಿಕ್ಸಿ","Kitchen noise","ಅಡುಗೆಮನೆಯ ಶಬ್ದ"],
    ["Umbrella","ಕೊಡೆ","Raincoat","ರೇನ್‌ಕೋಟ್","Rain","ಮಳೆ"],
    ["Mirror","ಕನ್ನಡಿ","Comb","ಬಾಚಣಿಗೆ","Hair styling","ಕೂದಲು ಸರಿಮಾಡುವುದು"],
    ["Pillow","ದಿಂಬು","Blanket","ಹೊದಿಕೆ","Sleep","ನಿದ್ದೆ"],
    ["Fan","ಫ್ಯಾನ್","AC","ಎಸಿ","Summer relief","ಬೇಸಿಗೆಯ ನೆಮ್ಮದಿ"],
    ["Clock","ಗಡಿಯಾರ","Calendar","ಕ್ಯಾಲೆಂಡರ್","Hangs on the wall","ಗೋಡೆಗೆ ನೇತುಹಾಕುವುದು"],
    ["Key","ಬೀಗದ ಕೈ","Lock","ಬೀಗ","Security","ಭದ್ರತೆ"],
    ["Broom","ಪೊರಕೆ","Bucket","ಬಕೆಟ್","Housework","ಮನೆಗೆಲಸ"],
    ["Television","ಟಿವಿ","Radio","ರೇಡಿಯೋ","News","ಸುದ್ದಿ"],
    ["Spoon","ಚಮಚ","Fork","ಫೋರ್ಕ್","Dining table","ಊಟದ ಮೇಜು"],
    ["Chair","ಕುರ್ಚಿ","Sofa","ಸೋಫಾ","Living room","ಹಾಲ್"],
    ["Lamp","ದೀಪ","Candle","ಮೇಣದಬತ್ತಿ","Flame","ಜ್ವಾಲೆ"],
    ["Toothbrush","ಹಲ್ಲುಜ್ಜುವ ಬ್ರಷ್","Toothpaste","ಟೂತ್‌ಪೇಸ್ಟ್","Teeth","ಹಲ್ಲು"]
  ]},
  culture: { name: "Festivals & culture", words: [
    ["Dasara","ದಸರಾ","Diwali","ದೀಪಾವಳಿ","Holidays and lights","ರಜೆ ಮತ್ತು ದೀಪಗಳು"],
    ["Ugadi","ಯುಗಾದಿ","Sankranti","ಸಂಕ್ರಾಂತಿ","Jaggery","ಬೆಲ್ಲ"],
    ["Ganesha Chaturthi","ಗಣೇಶ ಚತುರ್ಥಿ","Krishna Janmashtami","ಕೃಷ್ಣ ಜನ್ಮಾಷ್ಟಮಿ","Celebrating a god","ದೇವರ ಉತ್ಸವ"],
    ["Yakshagana","ಯಕ್ಷಗಾನ","Bharatanatyam","ಭರತನಾಟ್ಯ","Stage performance","ರಂಗ ಪ್ರದರ್ಶನ"],
    ["Rangoli","ರಂಗೋಲಿ","Mehendi","ಮೆಹಂದಿ","Colourful design","ಬಣ್ಣದ ಚಿತ್ತಾರ"],
    ["Wedding","ಮದುವೆ","Birthday","ಹುಟ್ಟುಹಬ್ಬ","Party","ಪಾರ್ಟಿ"],
    ["Kite","ಗಾಳಿಪಟ","Balloon","ಬಲೂನು","Sky","ಆಕಾಶ"],
    ["Firecracker","ಪಟಾಕಿ","Diya","ಹಣತೆ","Deepavali","ದೀಪಾವಳಿ"],
    ["Jasmine","ಮಲ್ಲಿಗೆ","Rose","ಗುಲಾಬಿ","Fragrance","ಸುಗಂಧ"],
    ["Saree","ಸೀರೆ","Dhoti","ಪಂಚೆ","Traditional wear","ಸಾಂಪ್ರದಾಯಿಕ ಉಡುಪು"],
    ["Veena","ವೀಣೆ","Flute","ಕೊಳಲು","Music","ಸಂಗೀತ"],
    ["Channapatna toys","ಚನ್ನಪಟ್ಟಣದ ಗೊಂಬೆಗಳು","Dasara dolls","ದಸರಾ ಗೊಂಬೆಗಳು","Handmade","ಕೈಯಿಂದ ಮಾಡಿದ್ದು"]
  ]},
  sports: { name: "Sports & games", words: [
    ["Cricket","ಕ್ರಿಕೆಟ್","Football","ಫುಟ್‌ಬಾಲ್","Ball game","ಚೆಂಡಿನ ಆಟ"],
    ["Kabaddi","ಕಬಡ್ಡಿ","Kho-Kho","ಖೋ-ಖೋ","Chasing game","ಹಿಡಿಯುವ ಆಟ"],
    ["Chess","ಚದುರಂಗ","Carrom","ಕೇರಂ","Indoor game","ಒಳಾಂಗಣ ಆಟ"],
    ["Badminton","ಬ್ಯಾಡ್ಮಿಂಟನ್","Tennis","ಟೆನಿಸ್","Racket","ರಾಕೆಟ್"],
    ["Swimming","ಈಜು","Running","ಓಟ","Fitness","ವ್ಯಾಯಾಮ"],
    ["Gilli Danda","ಚಿನ್ನಿ ದಾಂಡು","Marbles","ಗೋಲಿ","Village game","ಹಳ್ಳಿ ಆಟ"],
    ["Hide and seek","ಕಣ್ಣಾಮುಚ್ಚಾಲೆ","Lagori","ಲಗೋರಿ","Kids playing outside","ಮಕ್ಕಳ ಹೊರಾಂಗಣ ಆಟ"],
    ["Snakes and Ladders","ಹಾವು ಏಣಿ ಆಟ","Ludo","ಲೂಡೋ","Dice","ದಾಳ"],
    ["Cycling","ಸೈಕಲ್ ಸವಾರಿ","Skating","ಸ್ಕೇಟಿಂಗ್","Wheels","ಚಕ್ರಗಳು"],
    ["Wrestling","ಕುಸ್ತಿ","Boxing","ಬಾಕ್ಸಿಂಗ್","Fighting sport","ಹೋರಾಟದ ಕ್ರೀಡೆ"]
  ]},
  jobs: { name: "Jobs", words: [
    ["Doctor","ವೈದ್ಯ","Nurse","ದಾದಿ","Patients","ರೋಗಿಗಳು"],
    ["Teacher","ಶಿಕ್ಷಕ","Principal","ಮುಖ್ಯೋಪಾಧ್ಯಾಯ","Classroom","ತರಗತಿ"],
    ["Farmer","ರೈತ","Gardener","ತೋಟಗಾರ","Watering plants","ಗಿಡಗಳಿಗೆ ನೀರು"],
    ["Police","ಪೊಲೀಸ್","Soldier","ಸೈನಿಕ","Uniform","ಸಮವಸ್ತ್ರ"],
    ["Pilot","ಪೈಲಟ್","Driver","ಚಾಲಕ","Controls a vehicle","ವಾಹನ ಚಲಾಯಿಸುತ್ತಾರೆ"],
    ["Cook","ಅಡುಗೆಯವರು","Waiter","ವೇಟರ್","Restaurant staff","ಹೋಟೆಲ್ ಸಿಬ್ಬಂದಿ"],
    ["Tailor","ದರ್ಜಿ","Barber","ಕ್ಷೌರಿಕ","Scissors","ಕತ್ತರಿ"],
    ["Lawyer","ವಕೀಲ","Judge","ನ್ಯಾಯಾಧೀಶ","Court case","ಕೋರ್ಟ್ ಕೇಸ್"],
    ["Postman","ಅಂಚೆಯವರು","Delivery person","ಡೆಲಿವರಿ ಹುಡುಗ","Parcel","ಪಾರ್ಸೆಲ್"],
    ["Actor","ನಟ","Singer","ಗಾಯಕ","Famous","ಪ್ರಸಿದ್ಧ"],
    ["Software engineer","ಸಾಫ್ಟ್‌ವೇರ್ ಎಂಜಿನಿಯರ್","Designer","ವಿನ್ಯಾಸಕಾರ","Office laptop","ಆಫೀಸ್ ಲ್ಯಾಪ್‌ಟಾಪ್"]
  ]}
};
