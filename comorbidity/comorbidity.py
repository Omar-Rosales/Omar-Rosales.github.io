"""Comorbidity indices from diagnosis codes: the NCI Comorbidity Index, Charlson and Elixhauser.

    import pandas as pd
    from comorbidity import comorbidity

    claims = pd.read_csv("claims.csv", dtype=str)      # one row for each claim
    scores = comorbidity(claims, id="patient_id", codes=["dx1", "dx2", "dx3"],
                         date="from_date", end="thru_date", hospital="claim_type", index_date="diagnosis_date")

The result has one row for each person who has a claim in the window, with these columns.

    nci_index, nci_charlson      NCI Comorbidity Index and the Charlson score without cancer, as NCI's macro of 2021 computes them
    cci_charlson, cci_quan       Charlson score with the weights of 1987 and with Quan's weights of 2011, cancer included
    elix_van_walraven, elix_count   van Walraven's score and the number of Elixhauser conditions
    nci_..., cci_..., elix_...   1 or 0 for each condition

How claims are read, which follows NCI.comorbidity.macro.sas (created 9/21/2021, updated 3/15/2022).

    version     "date" reads a claim that ends before October 1, 2015 as ICD-9-CM and a later one as ICD-10-CM. "9" or "10" fixes it.
    window      Only claims that start in the window count. Give two columns with window=("start", "end"), or index_date= and months=,
                which takes the calendar months before the month of that date, as NCI recommends before a cancer diagnosis.
    confirm     A condition counts when it is on a hospital claim, or on two claims more than 30 days apart. Claims up to 30 days
                outside the window can confirm one inside it. This is the rule-out option of the macro. With confirm=False every
                claim counts. Left out, it is used when both the dates and the hospital column are given.
    hospital    A column that is True for a hospital stay, or text that begins with M (MedPAR), IP, inpatient or hospital.

Codes are compared without dots and blanks, in capitals. The lists come from Quan et al. (Med Care 2005;43:1130-9), and tests/make_codes.py
says how they were checked. This file is independent work. It is not a product of NCI.
Copyright (c) 2026 Omar Rosales. MIT License, https://github.com/Omar-Rosales/omar-rosales.github.io/blob/main/LICENSE
"""
import json

import pandas as pd

# codes begin
CODES = json.loads(r'''{"nci":{"labels":{"acute_mi":"Acute myocardial infarction","history_mi":"History of myocardial infarction","chf":"Congestive heart failure","pvd":"Peripheral vascular disease","cvd":"Cerebrovascular disease","copd":"Chronic obstructive pulmonary disease","dementia":"Dementia","paralysis":"Hemiplegia or paraplegia","diabetes":"Diabetes","diabetes_comp":"Diabetes with complications","renal_disease":"Moderate or severe renal disease","mild_liver_disease":"Mild liver disease","liver_disease":"Moderate or severe liver disease","ulcers":"Peptic ulcer disease","rheum_disease":"Rheumatologic disease","aids":"AIDS"},"9":{"acute_mi":{"p":["410"],"r":[]},"history_mi":{"p":["412"],"r":[]},"chf":{"p":["39891","40201","40211","40291","40401","40403","40411","40413","40491","40493","428"],"r":[["4254","4259"]]},"pvd":{"p":["0930","440","441","4471","5571","5579","V434"],"r":[["4431","4439"]]},"cvd":{"p":["36234"],"r":[["430","438"]]},"copd":{"p":["4168","4169","5064","5081","5088"],"r":[["490","505"]]},"dementia":{"p":["290","2941","3312"],"r":[]},"paralysis":{"p":["3341","342","343","3449"],"r":[["3440","3446"]]},"diabetes":{"p":["2500","2501","2502","2503","2508","2509"],"r":[]},"diabetes_comp":{"p":["2504","2505","2506","2507"],"r":[]},"renal_disease":{"p":["40301","40311","40391","40402","40403","40412","40413","40492","40493","582","585","586","5880","V420","V451","V56"],"r":[["5830","5837"]]},"mild_liver_disease":{"p":["07022","07023","07032","07033","07044","07054","0706","0709","570","571","5733","5734","5738","5739","V427"],"r":[]},"liver_disease":{"p":[],"r":[["4560","4562"],["5722","5728"]]},"ulcers":{"p":[],"r":[["531","534"]]},"rheum_disease":{"p":["4465","7148","725"],"r":[["7100","7104"],["7140","7142"]]},"aids":{"p":[],"r":[["042","044"]]}},"10":{"acute_mi":{"p":["I21","I22"],"r":[]},"history_mi":{"p":["I252"],"r":[]},"chf":{"p":["I099","I110","I130","I132","I255","I420","I43","I50","P290"],"r":[["I425","I429"]]},"pvd":{"p":["I70","I71","I731","I738","I739","I771","I790","I792","K551","K558","K559","Z958","Z959"],"r":[]},"cvd":{"p":["G45","G46","H340","I6"],"r":[]},"copd":{"p":["I278","I279","J684","J701","J703"],"r":[["J40","J47"],["J60","J67"]]},"dementia":{"p":["F051","G30","G311"],"r":[["F00","F03"]]},"paralysis":{"p":["G041","G114","G801","G802","G81","G82","G839"],"r":[["G830","G834"]]},"diabetes":{"p":["E100","E101","E106","E108","E109","E110","E111","E116","E118","E119","E130","E131","E136","E138","E139"],"r":[]},"diabetes_comp":{"p":["E102","E103","E104","E105","E107","E112","E113","E114","E115","E117","E132","E133","E134","E135","E137"],"r":[]},"renal_disease":{"p":["I120","I131","N18","N19","N250","Z940","Z992"],"r":[["N032","N037"],["N052","N057"],["Z490","Z492"]]},"mild_liver_disease":{"p":["B18","K709","K717","K73","K74","K760","K768","K769","Z944"],"r":[["K700","K703"],["K713","K715"],["K762","K764"]]},"liver_disease":{"p":["I850","I859","I864","I982","K704","K711","K721","K729","K765","K766","K767"],"r":[]},"ulcers":{"p":[],"r":[["K25","K28"]]},"rheum_disease":{"p":["M05","M06","M315","M32","M33","M34","M351","M353","M360"],"r":[]},"aids":{"p":["B20","B21","B22","B24"],"r":[]}},"index":[["acute_mi",0.12624],["history_mi",0.07999],["chf",0.64441],["pvd",0.26232],["cvd",0.27868],["copd",0.52487],["dementia",0.72219],["paralysis",0.39882],["diabetes diabetes_comp",0.29408],["renal_disease",0.4701],["mild_liver_disease liver_disease",0.73803],["ulcers",0.07506],["rheum_disease",0.21905],["aids",0.58362]],"charlson":[["acute_mi history_mi",1],["chf",1],["pvd",1],["cvd",1],["copd",1],["dementia",1],["paralysis",2],["diabetes",1,"diabetes_comp"],["diabetes_comp",2],["renal_disease",2],["mild_liver_disease",1,"liver_disease"],["liver_disease",3],["ulcers",1],["rheum_disease",1],["aids",6]]},"charlson":{"labels":{"mi":"Myocardial infarction","chf":"Congestive heart failure","pvd":"Peripheral vascular disease","cevd":"Cerebrovascular disease","dementia":"Dementia","cpd":"Chronic pulmonary disease","rheumd":"Rheumatic disease","pud":"Peptic ulcer disease","mld":"Mild liver disease","diab":"Diabetes without chronic complication","diabwc":"Diabetes with chronic complication","hp":"Hemiplegia or paraplegia","rend":"Renal disease","canc":"Any malignancy, including lymphoma and leukemia","msld":"Moderate or severe liver disease","metacanc":"Metastatic solid tumor","aids":"AIDS/HIV"},"9":{"mi":{"p":["410","412"]},"chf":{"p":["39891","40201","40211","40291","40401","40403","40411","40413","40491","40493","4254","4255","4256","4257","4258","4259","428"]},"pvd":{"p":["0930","4373","440","441","4431","4432","4433","4434","4435","4436","4437","4438","4439","4471","5571","5579","V434"]},"cevd":{"p":["36234","430","431","432","433","434","435","436","437","438"]},"dementia":{"p":["290","2941","3312"]},"cpd":{"p":["4168","4169","490","491","492","493","494","495","496","497","498","499","500","501","502","503","504","505","5064","5081","5088"]},"rheumd":{"p":["4465","7100","7101","7102","7103","7104","7140","7141","7142","7148","725"]},"pud":{"p":["531","532","533","534"]},"mld":{"p":["07022","07023","07032","07033","07044","07054","0706","0709","570","571","5733","5734","5738","5739","V427"]},"diab":{"p":["2500","2501","2502","2503","2508","2509"]},"diabwc":{"p":["2504","2505","2506","2507"]},"hp":{"p":["3341","342","343","3440","3441","3442","3443","3444","3445","3446","3449"]},"rend":{"p":["40301","40311","40391","40402","40403","40412","40413","40492","40493","582","5830","5831","5832","5833","5834","5835","5836","5837","585","586","5880","V420","V451","V56"]},"canc":{"p":["140","141","142","143","144","145","146","147","148","149","150","151","152","153","154","155","156","157","158","159","160","161","162","163","164","165","166","167","168","169","170","171","172","174","175","176","177","178","179","180","181","182","183","184","185","186","187","188","189","190","191","192","193","194","195","200","201","202","203","204","205","206","207","208","2386"]},"msld":{"p":["4560","4561","4562","5722","5723","5724","5725","5726","5727","5728"]},"metacanc":{"p":["196","197","198","199"]},"aids":{"p":["042","043","044"]}},"10":{"mi":{"p":["I21","I22","I252"]},"chf":{"p":["I099","I110","I130","I132","I255","I420","I425","I426","I427","I428","I429","I43","I50","P290"]},"pvd":{"p":["I70","I71","I731","I738","I739","I771","I790","I792","K551","K558","K559","Z958","Z959"]},"cevd":{"p":["G45","G46","H340","I60","I61","I62","I63","I64","I65","I66","I67","I68","I69"]},"dementia":{"p":["F00","F01","F02","F03","F051","G30","G311"]},"cpd":{"p":["I278","I279","J40","J41","J42","J43","J44","J45","J46","J47","J60","J61","J62","J63","J64","J65","J66","J67","J684","J701","J703"]},"rheumd":{"p":["M05","M06","M315","M32","M33","M34","M351","M353","M360"]},"pud":{"p":["K25","K26","K27","K28"]},"mld":{"p":["B18","K700","K701","K702","K703","K709","K713","K714","K715","K717","K73","K74","K760","K762","K763","K764","K768","K769","Z944"]},"diab":{"p":["E100","E101","E106","E108","E109","E110","E111","E116","E118","E119","E120","E121","E126","E128","E129","E130","E131","E136","E138","E139","E140","E141","E146","E148","E149"]},"diabwc":{"p":["E102","E103","E104","E105","E107","E112","E113","E114","E115","E117","E122","E123","E124","E125","E127","E132","E133","E134","E135","E137","E142","E143","E144","E145","E147"]},"hp":{"p":["G041","G114","G801","G802","G81","G82","G830","G831","G832","G833","G834","G839"]},"rend":{"p":["I120","I131","N032","N033","N034","N035","N036","N037","N052","N053","N054","N055","N056","N057","N18","N19","N250","Z490","Z491","Z492","Z940","Z992"]},"canc":{"p":["C00","C01","C02","C03","C04","C05","C06","C07","C08","C09","C10","C11","C12","C13","C14","C15","C16","C17","C18","C19","C20","C21","C22","C23","C24","C25","C26","C30","C31","C32","C33","C34","C37","C38","C39","C40","C41","C43","C45","C46","C47","C48","C49","C50","C51","C52","C53","C54","C55","C56","C57","C58","C60","C61","C62","C63","C64","C65","C66","C67","C68","C69","C70","C71","C72","C73","C74","C75","C76","C81","C82","C83","C84","C85","C88","C90","C91","C92","C93","C94","C95","C96","C97"]},"msld":{"p":["I850","I859","I864","I982","K704","K711","K721","K729","K765","K766","K767"]},"metacanc":{"p":["C77","C78","C79","C80"]},"aids":{"p":["B20","B21","B22","B24"]}},"weights":{"charlson":{"mi":1,"chf":1,"pvd":1,"cevd":1,"dementia":1,"cpd":1,"rheumd":1,"pud":1,"mld":1,"diab":1,"diabwc":2,"hp":2,"rend":2,"canc":2,"msld":3,"metacanc":6,"aids":6},"quan":{"mi":0,"chf":2,"pvd":0,"cevd":0,"dementia":2,"cpd":1,"rheumd":1,"pud":0,"mld":2,"diab":0,"diabwc":1,"hp":2,"rend":1,"canc":2,"msld":4,"metacanc":6,"aids":4}},"over":[["msld","mld"],["diabwc","diab"],["metacanc","canc"]]},"elixhauser":{"labels":{"chf":"Congestive heart failure","carit":"Cardiac arrhythmias","valv":"Valvular disease","pcd":"Pulmonary circulation disorders","pvd":"Peripheral vascular disorders","hypunc":"Hypertension, uncomplicated","hypc":"Hypertension, complicated","para":"Paralysis","ond":"Other neurological disorders","cpd":"Chronic pulmonary disease","diabunc":"Diabetes, uncomplicated","diabc":"Diabetes, complicated","hypothy":"Hypothyroidism","rf":"Renal failure","ld":"Liver disease","pud":"Peptic ulcer disease, excluding bleeding","aids":"AIDS/HIV","lymph":"Lymphoma","metacanc":"Metastatic cancer","solidtum":"Solid tumor without metastasis","rheumd":"Rheumatoid arthritis or collagen vascular diseases","coag":"Coagulopathy","obes":"Obesity","wloss":"Weight loss","fed":"Fluid and electrolyte disorders","blane":"Blood loss anemia","dane":"Deficiency anemia","alcohol":"Alcohol abuse","drug":"Drug abuse","psycho":"Psychoses","depre":"Depression"},"9":{"chf":{"p":["39891","40201","40211","40291","40401","40403","40411","40413","40491","40493","4254","4255","4256","4257","4258","4259","428"]},"carit":{"p":["4260","42610","42612","42613","4267","4269","4270","4271","4272","4273","4274","4276","4277","4278","4279","7850","99601","99604","V450","V533"]},"valv":{"p":["0932","394","395","396","397","424","7463","7464","7465","7466","V422","V433"]},"pcd":{"p":["4150","4151","416","4170","4178","4179"]},"pvd":{"p":["0930","4373","440","441","4431","4432","4433","4434","4435","4436","4437","4438","4439","4471","5571","5579","V434"]},"hypunc":{"p":["401"]},"hypc":{"p":["402","403","404","405"]},"para":{"p":["3341","342","343","3440","3441","3442","3443","3444","3445","3446","3449"]},"ond":{"p":["3319","3320","3321","3334","3335","33392","334","335","3362","340","341","345","3481","3483","7803","7843"]},"cpd":{"p":["4168","4169","490","491","492","493","494","495","496","497","498","499","500","501","502","503","504","505","5064","5081","5088"]},"diabunc":{"p":["2500","2501","2502","2503"]},"diabc":{"p":["2504","2505","2506","2507","2508","2509"]},"hypothy":{"p":["2409","243","244","2461","2468"]},"rf":{"p":["40301","40311","40391","40402","40403","40412","40413","40492","40493","585","586","5880","V420","V451","V56"]},"ld":{"p":["07022","07023","07032","07033","07044","07054","0706","0709","4560","4561","4562","570","571","5722","5723","5724","5725","5726","5727","5728","5733","5734","5738","5739","V427"]},"pud":{"p":["5317","5319","5327","5329","5337","5339","5347","5349"]},"aids":{"p":["042","043","044"]},"lymph":{"p":["200","201","202","2030","2386"]},"metacanc":{"p":["196","197","198","199"]},"solidtum":{"p":["140","141","142","143","144","145","146","147","148","149","150","151","152","153","154","155","156","157","158","159","160","161","162","163","164","165","166","167","168","169","170","171","172","174","175","176","177","178","179","180","181","182","183","184","185","186","187","188","189","190","191","192","193","194","195"]},"rheumd":{"p":["446","7010","7100","7101","7102","7103","7104","7108","7109","7112","714","7193","720","725","7285","72889","72930"]},"coag":{"p":["286","2871","2873","2874","2875"]},"obes":{"p":["2780"]},"wloss":{"p":["260","261","262","263","7832","7994"]},"fed":{"p":["2536","276"]},"blane":{"p":["2800"]},"dane":{"p":["2801","2802","2803","2804","2805","2806","2807","2808","2809","281"]},"alcohol":{"p":["2652","2911","2912","2913","2915","2916","2917","2918","2919","3030","3039","3050","3575","4255","5353","5710","5711","5712","5713","980","V113"]},"drug":{"p":["292","304","3052","3053","3054","3055","3056","3057","3058","3059","V6542"]},"psycho":{"p":["2938","295","29604","29614","29644","29654","297","298"]},"depre":{"p":["2962","2963","2965","3004","309","311"]}},"10":{"chf":{"p":["I099","I110","I130","I132","I255","I420","I425","I426","I427","I428","I429","I43","I50","P290"]},"carit":{"p":["I441","I442","I443","I456","I459","I47","I48","I49","R000","R001","R008","T821","Z450","Z950"]},"valv":{"p":["A520","I05","I06","I07","I08","I091","I098","I34","I35","I36","I37","I38","I39","Q230","Q231","Q232","Q233","Z952","Z953","Z954"]},"pcd":{"p":["I26","I27","I280","I288","I289"]},"pvd":{"p":["I70","I71","I731","I738","I739","I771","I790","I792","K551","K558","K559","Z958","Z959"]},"hypunc":{"p":["I10"]},"hypc":{"p":["I11","I12","I13","I15"]},"para":{"p":["G041","G114","G801","G802","G81","G82","G830","G831","G832","G833","G834","G839"]},"ond":{"p":["G10","G11","G12","G13","G20","G21","G22","G254","G255","G312","G318","G319","G32","G35","G36","G37","G40","G41","G931","G934","R470","R56"]},"cpd":{"p":["I278","I279","J40","J41","J42","J43","J44","J45","J46","J47","J60","J61","J62","J63","J64","J65","J66","J67","J684","J701","J703"]},"diabunc":{"p":["E100","E101","E109","E110","E111","E119","E120","E121","E129","E130","E131","E139","E140","E141","E149"]},"diabc":{"p":["E102","E103","E104","E105","E106","E107","E108","E112","E113","E114","E115","E116","E117","E118","E122","E123","E124","E125","E126","E127","E128","E132","E133","E134","E135","E136","E137","E138","E142","E143","E144","E145","E146","E147","E148"]},"hypothy":{"p":["E00","E01","E02","E03","E890"]},"rf":{"p":["I120","I131","N18","N19","N250","Z490","Z491","Z492","Z940","Z992"]},"ld":{"p":["B18","I85","I864","I982","K70","K711","K713","K714","K715","K717","K72","K73","K74","K760","K762","K763","K764","K765","K766","K767","K768","K769","Z944"]},"pud":{"p":["K257","K259","K267","K269","K277","K279","K287","K289"]},"aids":{"p":["B20","B21","B22","B24"]},"lymph":{"p":["C81","C82","C83","C84","C85","C88","C900","C902","C96"]},"metacanc":{"p":["C77","C78","C79","C80"]},"solidtum":{"p":["C00","C01","C02","C03","C04","C05","C06","C07","C08","C09","C10","C11","C12","C13","C14","C15","C16","C17","C18","C19","C20","C21","C22","C23","C24","C25","C26","C30","C31","C32","C33","C34","C37","C38","C39","C40","C41","C43","C45","C46","C47","C48","C49","C50","C51","C52","C53","C54","C55","C56","C57","C58","C60","C61","C62","C63","C64","C65","C66","C67","C68","C69","C70","C71","C72","C73","C74","C75","C76","C97"]},"rheumd":{"p":["L940","L941","L943","M05","M06","M08","M120","M123","M30","M310","M311","M312","M313","M32","M33","M34","M35","M45","M461","M468","M469"]},"coag":{"p":["D65","D66","D67","D68","D691","D693","D694","D695","D696"]},"obes":{"p":["E66"]},"wloss":{"p":["E40","E41","E42","E43","E44","E45","E46","R634","R64"]},"fed":{"p":["E222","E86","E87"]},"blane":{"p":["D500"]},"dane":{"p":["D508","D509","D51","D52","D53"]},"alcohol":{"p":["E52","F10","G621","I426","K292","K700","K703","K709","T51","Z502","Z714","Z721"]},"drug":{"p":["F11","F12","F13","F14","F15","F16","F18","F19","Z715","Z722"]},"psycho":{"p":["F20","F22","F23","F24","F25","F28","F29","F302","F312","F315"]},"depre":{"p":["F204","F313","F314","F315","F32","F33","F341","F412","F432"]}},"weights":{"van_walraven":{"chf":7,"carit":5,"valv":-1,"pcd":4,"pvd":2,"hypunc":0,"hypc":0,"para":7,"ond":6,"cpd":3,"diabunc":0,"diabc":0,"hypothy":0,"rf":5,"ld":11,"pud":0,"aids":0,"lymph":9,"metacanc":12,"solidtum":4,"rheumd":0,"coag":3,"obes":-4,"wloss":6,"fed":5,"blane":-2,"dane":-2,"alcohol":0,"drug":-7,"psycho":0,"depre":-3}},"over":[["hypc","hypunc"],["diabc","diabunc"],["metacanc","solidtum"]]}}''')
# codes end

CUTOVER = pd.Timestamp("2015-10-01")        # claims that end before this day are ICD-9-CM
APART = 30                                  # two claims confirm a condition when they are more than this many days apart
PREFIX = {"nci": "nci", "charlson": "cci", "elixhauser": "elix"}
SCORES = ["nci_index", "nci_charlson", "cci_charlson", "cci_quan", "elix_van_walraven", "elix_count"]
FLAGS = [f"{prefix}_{name}" for index, prefix in PREFIX.items() for name in CODES[index]["labels"]] if CODES else []
_found = {}


def clean(code):
    """A code as the lists have it: capitals, without dots and blanks."""
    return "" if code is None or code != code else str(code).upper().replace(".", "").replace(" ", "")


def _has(code, entry):
    """NCI's macro compares on the first characters of a code. Its ranges fill a short code with blanks, as SAS does."""
    if any(code.startswith(p) for p in entry["p"]):
        return True
    return any(low <= code[:len(low)].ljust(len(low)) <= high for low, high in entry.get("r", ()))


def conditions_of(code, version):
    """The conditions that a code counts for, as column names such as nci_chf, cci_chf and elix_chf."""
    key = (code, version)
    if key not in _found:
        _found[key] = tuple(f"{prefix}_{name}" for index, prefix in PREFIX.items() for name, entry in CODES[index][version].items() if _has(code, entry))
    return _found[key]


def window_before(day, months=12):
    """The calendar months before the month of a date: for June 17, 2019 and 12 months, June 1, 2018 to May 31, 2019."""
    month = pd.Timestamp(day).to_period("M")
    return (month - months).start_time, month.start_time - pd.Timedelta(days=1)


def is_hospital(value):
    """Whether the type of a claim says hospital stay. NCI's macro looks for an M, for MedPAR."""
    if isinstance(value, bool):
        return value
    text = str(value).strip().lower()
    return text.startswith(("m", "ip", "inp", "hosp")) or text in ("h", "true", "1")


def add_scores(flags):
    """The six scores from a table of 1 and 0 with the columns of FLAGS."""
    out = pd.DataFrame(index=flags.index)

    def any_of(names):
        return flags[[f"nci_{name}" for name in names.split()]].any(axis=1)

    out["nci_index"] = sum(weight * any_of(names) for names, weight in CODES["nci"]["index"]).round(5)
    out["nci_charlson"] = sum(term[1] * (any_of(term[0]) & ~(any_of(term[2]) if len(term) > 2 else False)) for term in CODES["nci"]["charlson"])
    for index, prefix in (("charlson", "cci"), ("elixhauser", "elix")):
        names = list(CODES[index]["labels"])
        mine = flags[[f"{prefix}_{name}" for name in names]].set_axis(names, axis=1).copy()
        for severe, mild in CODES[index]["over"]:              # the milder form does not count beside the severe one
            mine.loc[mine[severe] == 1, mild] = 0
        for name, weights in CODES[index]["weights"].items():
            out[f"{prefix}_{name}"] = sum(mine[c] * w for c, w in weights.items())
        if index == "elixhauser":
            out["elix_count"] = mine.sum(axis=1)
    return pd.concat([out[SCORES].astype({c: int for c in SCORES[1:]}), flags], axis=1)


def comorbidity(claims, id="id", codes="code", date=None, end=None, hospital=None, window=None, index_date=None, months=12, version="date", confirm=None):
    """One row of scores and conditions for each person. The text at the top of this file explains the settings."""
    code_columns = [codes] if isinstance(codes, str) else list(codes)
    dated, windowed = date is not None, window is not None or index_date is not None
    confirm = (dated and hospital is not None) if confirm is None else confirm
    if (confirm or windowed or version == "date") and not dated:
        raise ValueError("The claims need a date for this: give date=, or set version to '9' or '10' and leave confirm and the window out.")
    t = pd.DataFrame({"id": claims[id].to_numpy()})
    t["start"] = pd.to_datetime(claims[date].to_numpy()).normalize() if dated else pd.NaT
    t["end"] = pd.to_datetime(claims[end].to_numpy()).normalize() if end is not None else t["start"]
    t["hospital"] = [is_hospital(v) for v in claims[hospital]] if hospital is not None else False
    t["inside"] = True
    keep = t["start"].notna() if dated else pd.Series(True, index=t.index)
    if windowed:
        if window is not None:
            low, high = (pd.to_datetime(claims[c].to_numpy()).normalize() for c in window)
        else:
            month = pd.to_datetime(claims[index_date].to_numpy()).to_period("M")
            low, high = (month - months).start_time, month.start_time - pd.Timedelta(days=1)
        slack = pd.Timedelta(days=APART if confirm else 0)
        keep &= (t["start"] >= low - slack) & (t["start"] <= high + slack)
        t["inside"] = (t["start"] >= low) & (t["start"] <= high)
    t["version"] = (t["end"].fillna(t["start"]) < CUTOVER).map({True: "9", False: "10"}) if version == "date" else str(version)
    t = t[keep.to_numpy()]
    people = pd.Index(t.loc[t["inside"], "id"].unique(), name="id")

    long = pd.concat([pd.DataFrame({"row": t.index, "code": claims[c].to_numpy()[t.index]}) for c in code_columns]).dropna()
    long = long.join(t, on="row")
    cleaned = {c: clean(c) for c in long["code"].unique()}
    long["found"] = [conditions_of(cleaned[c], v) for c, v in zip(long["code"], long["version"])]
    long = long.explode("found").dropna(subset=["found"])
    by = long.groupby(["id", "found"], sort=False)
    seen = pd.DataFrame({"first": by["start"].min(), "last": by["start"].max(), "hospital": by["hospital"].any(), "inside": by["inside"].any()})
    ok = seen["inside"] & (seen["hospital"] | ((seen["last"] - seen["first"]).dt.days > APART)) if confirm else seen["inside"]
    flags = seen[ok].assign(one=1)["one"].unstack("found", fill_value=0) if ok.any() else pd.DataFrame()
    flags = flags.reindex(index=people, columns=FLAGS, fill_value=0).fillna(0).astype(int)
    return add_scores(flags)
