CXX = g++
CXXFLAGS = -std=c++17 -Wall -Wextra -O2 -pthread -I../aed/include -Isrc
BIN_DIR = bin

all: $(BIN_DIR)/monitor_coletor

$(BIN_DIR)/monitor_coletor: src/main.cpp src/json_util.hpp src/coleta_so.hpp src/coleta_docker_http.hpp ../aed/include/FilaCircular.hpp ../aed/include/TabelaHash.hpp ../aed/include/Ordenacao.hpp ../aed/include/BuscaBinaria.hpp ../aed/include/BuscaSequencial.hpp
	@mkdir -p $(BIN_DIR)
	$(CXX) $(CXXFLAGS) src/main.cpp -o $@

clean:
	rm -rf $(BIN_DIR)

.PHONY: all clean
