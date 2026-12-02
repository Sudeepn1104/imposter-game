// Word bank. Each entry: [English, Kannada, close decoy English, close decoy Kannada].
// The decoy is used in Undercover mode (the imposter gets it instead of the secret word).
const CATS = {
  food: { name: "Food", words: [
    ["Dosa","ದೋಸೆ","Idli","ಇಡ್ಲಿ"],["Vada","ವಡೆ","Bonda","ಬೋಂಡಾ"],["Mysore Pak","ಮೈಸೂರು ಪಾಕ್","Jalebi","ಜಿಲೇಬಿ"],
    ["Biryani","ಬಿರಿಯಾನಿ","Pulao","ಪಲಾವ್"],["Mango","ಮಾವಿನಹಣ್ಣು","Jackfruit","ಹಲಸಿನಹಣ್ಣು"],["Coffee","ಕಾಫಿ","Tea","ಚಹಾ"],
    ["Ragi Mudde","ರಾಗಿ ಮುದ್ದೆ","Chapati","ಚಪಾತಿ"],["Bisi Bele Bath","ಬಿಸಿಬೇಳೆಬಾತ್","Puliyogare","ಪುಳಿಯೊಗರೆ"],
    ["Ice cream","ಐಸ್ ಕ್ರೀಮ್","Kulfi","ಕುಲ್ಫಿ"],["Pizza","ಪಿಜ್ಜಾ","Burger","ಬರ್ಗರ್"],["Coconut","ತೆಂಗಿನಕಾಯಿ","Banana","ಬಾಳೆಹಣ್ಣು"],
    ["Holige","ಹೋಳಿಗೆ","Chiroti","ಚಿರೋಟಿ"],["Pani Puri","ಪಾನಿಪುರಿ","Masala Puri","ಮಸಾಲಪುರಿ"],["Upma","ಉಪ್ಪಿಟ್ಟು","Kesari Bath","ಕೇಸರಿಬಾತ್"],
    ["Curd rice","ಮೊಸರನ್ನ","Lemon rice","ಚಿತ್ರಾನ್ನ"],["Sambar","ಸಾಂಬಾರ್","Rasam","ಸಾರು"]
  ]},
  animals: { name: "Animals", words: [
    ["Elephant","ಆನೆ","Camel","ಒಂಟೆ"],["Tiger","ಹುಲಿ","Lion","ಸಿಂಹ"],["Cat","ಬೆಕ್ಕು","Dog","ನಾಯಿ"],["Cow","ಹಸು","Buffalo","ಎಮ್ಮೆ"],
    ["Monkey","ಕೋತಿ","Squirrel","ಅಳಿಲು"],["Snake","ಹಾವು","Lizard","ಹಲ್ಲಿ"],["Peacock","ನವಿಲು","Parrot","ಗಿಳಿ"],
    ["Crow","ಕಾಗೆ","Sparrow","ಗುಬ್ಬಚ್ಚಿ"],["Fish","ಮೀನು","Frog","ಕಪ್ಪೆ"],["Horse","ಕುದುರೆ","Donkey","ಕತ್ತೆ"],
    ["Rabbit","ಮೊಲ","Deer","ಜಿಂಕೆ"],["Ant","ಇರುವೆ","Mosquito","ಸೊಳ್ಳೆ"],["Owl","ಗೂಬೆ","Bat","ಬಾವಲಿ"],["Tortoise","ಆಮೆ","Crab","ಏಡಿ"]
  ]},
  places: { name: "Places", words: [
    ["Mysuru Palace","ಮೈಸೂರು ಅರಮನೆ","Bengaluru Palace","ಬೆಂಗಳೂರು ಅರಮನೆ"],["Hampi","ಹಂಪಿ","Badami","ಬಾದಾಮಿ"],
    ["Jog Falls","ಜೋಗ ಜಲಪಾತ","Abbey Falls","ಅಬ್ಬೆ ಜಲಪಾತ"],["Coorg","ಕೊಡಗು","Chikkamagaluru","ಚಿಕ್ಕಮಗಳೂರು"],
    ["Lalbagh","ಲಾಲ್‌ಬಾಗ್","Cubbon Park","ಕಬ್ಬನ್ ಪಾರ್ಕ್"],["Beach","ಕಡಲತೀರ","Lake","ಕೆರೆ"],["Temple","ದೇವಸ್ಥಾನ","Church","ಚರ್ಚ್"],
    ["School","ಶಾಲೆ","College","ಕಾಲೇಜು"],["Hospital","ಆಸ್ಪತ್ರೆ","Medical shop","ಔಷಧಿ ಅಂಗಡಿ"],
    ["Bus stand","ಬಸ್ ನಿಲ್ದಾಣ","Railway station","ರೈಲು ನಿಲ್ದಾಣ"],["Market","ಮಾರುಕಟ್ಟೆ","Mall","ಮಾಲ್"],
    ["Cinema hall","ಚಿತ್ರಮಂದಿರ","Stadium","ಕ್ರೀಡಾಂಗಣ"],["Gol Gumbaz","ಗೋಲ ಗುಮ್ಮಟ","Taj Mahal","ತಾಜ್ ಮಹಲ್"]
  ]},
  home: { name: "Home things", words: [
    ["Pressure cooker","ಕುಕ್ಕರ್","Mixie","ಮಿಕ್ಸಿ"],["Umbrella","ಕೊಡೆ","Raincoat","ರೇನ್‌ಕೋಟ್"],["Mirror","ಕನ್ನಡಿ","Comb","ಬಾಚಣಿಗೆ"],
    ["Pillow","ದಿಂಬು","Blanket","ಹೊದಿಕೆ"],["Fan","ಫ್ಯಾನ್","AC","ಎಸಿ"],["Clock","ಗಡಿಯಾರ","Calendar","ಕ್ಯಾಲೆಂಡರ್"],
    ["Key","ಬೀಗದ ಕೈ","Lock","ಬೀಗ"],["Broom","ಪೊರಕೆ","Bucket","ಬಕೆಟ್"],["Television","ಟಿವಿ","Radio","ರೇಡಿಯೋ"],
    ["Spoon","ಚಮಚ","Fork","ಫೋರ್ಕ್"],["Chair","ಕುರ್ಚಿ","Sofa","ಸೋಫಾ"],["Lamp","ದೀಪ","Candle","ಮೇಣದಬತ್ತಿ"],
    ["Toothbrush","ಹಲ್ಲುಜ್ಜುವ ಬ್ರಷ್","Toothpaste","ಟೂತ್‌ಪೇಸ್ಟ್"]
  ]},
  culture: { name: "Festivals & culture", words: [
    ["Dasara","ದಸರಾ","Diwali","ದೀಪಾವಳಿ"],["Ugadi","ಯುಗಾದಿ","Sankranti","ಸಂಕ್ರಾಂತಿ"],
    ["Ganesha Chaturthi","ಗಣೇಶ ಚತುರ್ಥಿ","Krishna Janmashtami","ಕೃಷ್ಣ ಜನ್ಮಾಷ್ಟಮಿ"],["Yakshagana","ಯಕ್ಷಗಾನ","Bharatanatyam","ಭರತನಾಟ್ಯ"],
    ["Rangoli","ರಂಗೋಲಿ","Mehendi","ಮೆಹಂದಿ"],["Wedding","ಮದುವೆ","Birthday","ಹುಟ್ಟುಹಬ್ಬ"],["Kite","ಗಾಳಿಪಟ","Balloon","ಬಲೂನು"],
    ["Firecracker","ಪಟಾಕಿ","Diya","ಹಣತೆ"],["Jasmine","ಮಲ್ಲಿಗೆ","Rose","ಗುಲಾಬಿ"],["Saree","ಸೀರೆ","Dhoti","ಪಂಚೆ"],
    ["Veena","ವೀಣೆ","Flute","ಕೊಳಲು"],["Channapatna toys","ಚನ್ನಪಟ್ಟಣದ ಗೊಂಬೆಗಳು","Dasara dolls","ದಸರಾ ಗೊಂಬೆಗಳು"]
  ]},
  sports: { name: "Sports & games", words: [
    ["Cricket","ಕ್ರಿಕೆಟ್","Football","ಫುಟ್‌ಬಾಲ್"],["Kabaddi","ಕಬಡ್ಡಿ","Kho-Kho","ಖೋ-ಖೋ"],["Chess","ಚದುರಂಗ","Carrom","ಕೇರಂ"],
    ["Badminton","ಬ್ಯಾಡ್ಮಿಂಟನ್","Tennis","ಟೆನಿಸ್"],["Swimming","ಈಜು","Running","ಓಟ"],["Gilli Danda","ಚಿನ್ನಿ ದಾಂಡು","Marbles","ಗೋಲಿ"],
    ["Hide and seek","ಕಣ್ಣಾಮುಚ್ಚಾಲೆ","Lagori","ಲಗೋರಿ"],["Snakes and Ladders","ಹಾವು ಏಣಿ ಆಟ","Ludo","ಲೂಡೋ"],
    ["Cycling","ಸೈಕಲ್ ಸವಾರಿ","Skating","ಸ್ಕೇಟಿಂಗ್"],["Wrestling","ಕುಸ್ತಿ","Boxing","ಬಾಕ್ಸಿಂಗ್"]
  ]},
  jobs: { name: "Jobs", words: [
    ["Doctor","ವೈದ್ಯ","Nurse","ದಾದಿ"],["Teacher","ಶಿಕ್ಷಕ","Principal","ಮುಖ್ಯೋಪಾಧ್ಯಾಯ"],["Farmer","ರೈತ","Gardener","ತೋಟಗಾರ"],
    ["Police","ಪೊಲೀಸ್","Soldier","ಸೈನಿಕ"],["Pilot","ಪೈಲಟ್","Driver","ಚಾಲಕ"],["Cook","ಅಡುಗೆಯವರು","Waiter","ವೇಟರ್"],
    ["Tailor","ದರ್ಜಿ","Barber","ಕ್ಷೌರಿಕ"],["Lawyer","ವಕೀಲ","Judge","ನ್ಯಾಯಾಧೀಶ"],["Postman","ಅಂಚೆಯವರು","Delivery person","ಡೆಲಿವರಿ ಹುಡುಗ"],
    ["Auto driver","ಆಟೋ ಚಾಲಕ","Taxi driver","ಟ್ಯಾಕ್ಸಿ ಚಾಲಕ"],["Actor","ನಟ","Singer","ಗಾಯಕ"],
    ["Software engineer","ಸಾಫ್ಟ್‌ವೇರ್ ಎಂಜಿನಿಯರ್","Designer","ವಿನ್ಯಾಸಕಾರ"]
  ]}
};
