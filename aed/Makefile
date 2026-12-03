CXX = g++
CXXFLAGS = -std=c++17 -Wall -Wextra -O2 -Iinclude
BIN_DIR = bin
AED_HEADERS = $(wildcard include/*.hpp)

all: dirs $(BIN_DIR)/test_estruturas $(BIN_DIR)/test_buscas $(BIN_DIR)/benchmark $(BIN_DIR)/aed_cli

dirs:
	@mkdir -p $(BIN_DIR)

$(BIN_DIR)/test_estruturas: tests/test_estruturas.cpp src/GerenciadorEstoque.cpp $(AED_HEADERS) | dirs
	$(CXX) $(CXXFLAGS) tests/test_estruturas.cpp src/GerenciadorEstoque.cpp -o $@

$(BIN_DIR)/test_buscas: tests/test_buscas.cpp $(AED_HEADERS) | dirs
	$(CXX) $(CXXFLAGS) tests/test_buscas.cpp -o $@

$(BIN_DIR)/benchmark: src/benchmark.cpp src/GerenciadorEstoque.cpp $(AED_HEADERS) | dirs
	$(CXX) $(CXXFLAGS) src/benchmark.cpp src/GerenciadorEstoque.cpp -o $@

$(BIN_DIR)/aed_cli: src/cli.cpp src/GerenciadorEstoque.cpp $(AED_HEADERS) | dirs
	$(CXX) $(CXXFLAGS) src/cli.cpp src/GerenciadorEstoque.cpp -o $@

aed_cli: $(BIN_DIR)/aed_cli

test: dirs $(BIN_DIR)/test_estruturas $(BIN_DIR)/test_buscas $(BIN_DIR)/benchmark $(BIN_DIR)/aed_cli
	@echo "=========================================="
	@echo "Executando Testes de Estruturas Lineares..."
	@echo "=========================================="
	./$(BIN_DIR)/test_estruturas
	@echo "=========================================="
	@echo "Executando Testes de Buscas e Hash..."
	@echo "=========================================="
	./$(BIN_DIR)/test_buscas
	@echo "=========================================="
	@echo "Todos os testes em C++ passaram com 100%!"
	@echo "=========================================="
	sh tests/test_cli.sh ./$(BIN_DIR)/aed_cli

benchmark: dirs $(BIN_DIR)/benchmark
	./$(BIN_DIR)/benchmark

clean:
	rm -rf $(BIN_DIR) tests/test_estruturas tests/test_buscas tests/test_buscas_asan

.PHONY: all dirs test benchmark clean aed_cli
