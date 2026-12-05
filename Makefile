PY ?= python3

.PHONY: setup run baseline test serve all

setup:            ## install Python dependencies
	$(PY) -m pip install -r requirements.txt

run:              ## run the pipeline on data/uzspace_ch2_new_tashkent_pack -> outputs/ and app/data/
	$(PY) -m pipeline.run

baseline:         ## NDVI-loss baseline vs our rule on the 26 points -> outputs/baseline_comparison.csv
	$(PY) -m pipeline.baseline

test:             ## unit tests + checks on the outputs/ contract
	$(PY) -m pytest -q pipeline/tests

serve:            ## open http://localhost:8000/app/
	$(PY) -m http.server 8000

all: run baseline test
